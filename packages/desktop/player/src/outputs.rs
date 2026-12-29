//! The computer's sound outputs, and the audio formats to ask for on each.

use crate::messages::Output;
use cpal::traits::{DeviceTrait, HostTrait};
use cpal::{Device, SampleFormat};
use sendspin::protocol::messages::AudioFormatSpec;

/// FLAC's frame header cannot state a higher rate.
const FLAC_MAX_SAMPLE_RATE: u32 = 655_350;
/// What to ask for when an output does not say what it runs at.
const FALLBACK_FORMAT: OutputFormat = OutputFormat {
    sample_rate: 48_000,
    has_24_bits: false,
};

/// How an output runs: the format its audio reaches the system mixer in.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OutputFormat {
    pub sample_rate: u32,
    pub has_24_bits: bool,
}

/// An output found now, ready to open.
pub struct FoundOutput {
    pub device: Device,
    pub id: Option<String>,
    pub name: String,
    pub format: OutputFormat,
}

fn read_id(device: &Device) -> Option<String> {
    device.id().ok().map(|id| id.to_string())
}

fn read_name(device: &Device) -> String {
    device.description().map_or_else(
        |_| "Unknown output".to_string(),
        |description| description.name().to_string(),
    )
}

pub fn list() -> Result<Vec<Output>, String> {
    let host = cpal::default_host();
    let default_id = host.default_output_device().as_ref().and_then(read_id);
    let devices = host
        .output_devices()
        .map_err(|error| format!("The sound outputs could not be listed: {error}"))?;
    Ok(devices
        .filter_map(|device| {
            let id = read_id(&device)?;
            Some(Output {
                is_default: default_id.as_ref() == Some(&id),
                name: read_name(&device),
                id,
            })
        })
        .collect())
}

/// The output to play on. A chosen output that is not connected is an error:
/// playing on another one could wake a room nobody chose. With no choice, it is
/// the default output as a real device, because the default's own handle on
/// Windows is a virtual endpoint that reports no format of its own.
pub fn find(wanted_id: Option<&str>) -> Result<FoundOutput, String> {
    let host = cpal::default_host();
    let default = host.default_output_device();
    let id = match wanted_id {
        Some(id) => Some(id.to_string()),
        None => default.as_ref().and_then(read_id),
    };
    let listed = host
        .output_devices()
        .map_err(|error| format!("The sound outputs could not be listed: {error}"))?
        .find(|device| id.is_some() && read_id(device) == id);
    let device = match (listed, wanted_id) {
        (Some(device), _) => device,
        (None, Some(_)) => return Err("The chosen sound output is not connected.".to_string()),
        (None, None) => default.ok_or("This computer has no sound output.")?,
    };
    let format = device
        .default_output_config()
        .map_or(FALLBACK_FORMAT, |config| OutputFormat {
            sample_rate: config.sample_rate(),
            has_24_bits: holds_24_bits(config.sample_format()),
        });
    Ok(FoundOutput {
        id: read_id(&device),
        name: read_name(&device),
        device,
        format,
    })
}

/// Whether a sample format carries a 24-bit sample unchanged. A 32-bit float
/// does: its mantissa is 24 bits wide.
fn holds_24_bits(format: SampleFormat) -> bool {
    matches!(
        format,
        SampleFormat::I24
            | SampleFormat::U24
            | SampleFormat::I32
            | SampleFormat::U32
            | SampleFormat::I64
            | SampleFormat::U64
            | SampleFormat::F32
            | SampleFormat::F64
    )
}

/// The formats to ask Music Assistant for, best first. All are lossless and at
/// the output's own rate, so a track at that rate reaches the mixer unchanged,
/// and Music Assistant's resampler converts any other instead of the system's.
pub fn list_formats(format: OutputFormat) -> Vec<AudioFormatSpec> {
    let depths: &[u8] = if format.has_24_bits { &[24, 16] } else { &[16] };
    let codecs: &[&str] = if format.sample_rate <= FLAC_MAX_SAMPLE_RATE {
        &["flac", "pcm"]
    } else {
        &["pcm"]
    };
    codecs
        .iter()
        .flat_map(|codec| {
            depths.iter().map(|depth| AudioFormatSpec {
                codec: (*codec).to_string(),
                channels: 2,
                sample_rate: format.sample_rate,
                bit_depth: *depth,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn describe(format: OutputFormat) -> Vec<(String, u32, u8)> {
        list_formats(format)
            .into_iter()
            .map(|spec| (spec.codec, spec.sample_rate, spec.bit_depth))
            .collect()
    }

    #[test]
    fn asks_for_24_bit_flac_at_the_outputs_own_rate_first() {
        assert_eq!(
            describe(OutputFormat {
                sample_rate: 96_000,
                has_24_bits: true
            }),
            [
                ("flac".to_string(), 96_000, 24),
                ("flac".to_string(), 96_000, 16),
                ("pcm".to_string(), 96_000, 24),
                ("pcm".to_string(), 96_000, 16),
            ]
        );
    }

    #[test]
    fn asks_only_for_what_the_output_can_carry() {
        assert_eq!(
            describe(OutputFormat {
                sample_rate: 44_100,
                has_24_bits: false
            }),
            [
                ("flac".to_string(), 44_100, 16),
                ("pcm".to_string(), 44_100, 16),
            ]
        );
        assert_eq!(
            describe(OutputFormat {
                sample_rate: 705_600,
                has_24_bits: true
            }),
            [
                ("pcm".to_string(), 705_600, 24),
                ("pcm".to_string(), 705_600, 16),
            ]
        );
    }

    #[test]
    fn a_float_mixer_carries_24_bits_and_a_16_bit_one_does_not() {
        assert!(holds_24_bits(SampleFormat::F32));
        assert!(holds_24_bits(SampleFormat::I32));
        assert!(!holds_24_bits(SampleFormat::I16));
    }
}
