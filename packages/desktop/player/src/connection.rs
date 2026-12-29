//! One connection to Music Assistant, from the handshake until it ends.

use crate::messages::{send, Event, Settings};
use crate::outputs::{self, FoundOutput};
use sendspin::audio::decode::{Decoder, StreamDecoder};
use sendspin::audio::{
    AppliedControls, AudioBuffer, AudioFormat, CommitRejected, ControlUpdate, InstallRejected,
    PlayerEvent, PlayerSession, SyncedPlayer, SyncedPlayerConfig,
};
use sendspin::protocol::messages::{PlayerState, PlayerStateCommand, PlayerV1Support};
use sendspin::sync::ClockSync;
use sendspin::ProtocolClientBuilder;
use std::cell::RefCell;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc::UnboundedReceiver;

const BUFFER_CAPACITY: u32 = 16 * 1024 * 1024;
/// Time to open the output before the first sample plays.
const REQUIRED_LEAD_TIME_MS: u32 = 250;
/// Audio kept ahead, so a short network stall is not heard.
const MIN_BUFFER_MS: u32 = 500;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

/// The output in use, and what its stream was opened with.
struct OpenOutput {
    player: SyncedPlayer,
    id: Option<String>,
    name: String,
}

struct Playback {
    session: PlayerSession,
    clock_sync: Arc<parking_lot::Mutex<ClockSync>>,
    output_id: Option<String>,
    /// The rate the server was told to send.
    offered_rate: u32,
    decoder: Option<StreamDecoder>,
    output: Option<OpenOutput>,
    has_reported_bad_audio: bool,
}

impl Playback {
    fn close_output(&mut self) {
        if let Err(error) = self.session.release_output() {
            log::warn!("The sound output did not close cleanly: {error}");
        }
        self.output = None;
    }

    /// Open the wanted output for this format, or keep it open if it already
    /// fits: a newly opened output takes a moment to settle into sync.
    fn open_output(&mut self, format: &AudioFormat) -> Result<(), String> {
        let FoundOutput {
            device,
            id,
            name,
            format: output_format,
        } = outputs::find(self.output_id.as_deref())?;
        if output_format.sample_rate != self.offered_rate {
            return Err(format!(
                "{name} now runs at {} Hz.",
                output_format.sample_rate
            ));
        }
        if let Some(open) = &self.output {
            let is_same_format = open.player.format().sample_rate == format.sample_rate
                && open.player.format().channels == format.channels;
            if is_same_format && open.id.is_some() && open.id == id && !open.player.has_error() {
                return Ok(());
            }
        }
        self.close_output();
        let controls = self.session.controls().borrow().clone();
        let player = SyncedPlayer::new(
            format.clone(),
            Arc::clone(&self.clock_sync),
            SyncedPlayerConfig {
                device: Some(device),
                volume: controls.volume,
                muted: controls.muted,
                buffer_size: None,
            },
        )
        .map_err(|error| format!("{name} could not be opened: {error}"))?;
        match self
            .session
            .begin_output_install()
            .and_then(|permit| permit.install(player.control()))
        {
            // A closed session ends the event stream, which ends the connection.
            Ok(()) | Err(InstallRejected::Closed) => {}
            Err(error) => return Err(format!("{name} could not be used: {error}")),
        }
        self.output = Some(OpenOutput { player, id, name });
        Ok(())
    }

    fn handle(&mut self, event: PlayerEvent) -> Result<(), String> {
        match event {
            PlayerEvent::Start(config) => {
                self.decoder = None;
                self.has_reported_bad_audio = false;
                let decoder = StreamDecoder::new(&config)
                    .map_err(|error| format!("This audio format cannot be played: {error}"))?;
                self.open_output(decoder.format())?;
                self.decoder = Some(decoder);
                send(&Event::Playing {
                    codec: config.codec.clone(),
                    sample_rate: config.sample_rate,
                    bit_depth: config.bit_depth,
                    output_name: self
                        .output
                        .as_ref()
                        .map(|output| output.name.clone())
                        .unwrap_or_default(),
                });
            }
            PlayerEvent::Audio(work) => {
                let Some(decoder) = &self.decoder else {
                    return Ok(());
                };
                match decoder.decode(work.data()) {
                    Ok(samples) => {
                        let buffer = AudioBuffer {
                            timestamp: work.timestamp(),
                            samples,
                            format: decoder.format().clone(),
                        };
                        // A failed output is the next `OutputLost` event.
                        if let Err(CommitRejected::Output(error)) = work.commit(buffer) {
                            log::warn!("The sound output refused audio: {error}");
                        }
                    }
                    // Once per stream: a damaged stream fails 40 times a second.
                    Err(error) if !self.has_reported_bad_audio => {
                        self.has_reported_bad_audio = true;
                        log::warn!("Some audio could not be decoded: {error}");
                    }
                    Err(_) => {}
                }
            }
            PlayerEvent::OutputLost(error) => {
                log::warn!("The sound output was lost: {error}");
                self.close_output();
                if let Some(format) = self
                    .decoder
                    .as_ref()
                    .map(|decoder| decoder.format().clone())
                {
                    self.open_output(&format)?;
                }
            }
            PlayerEvent::Clear => {}
            PlayerEvent::End => {
                self.decoder = None;
                // An open output keeps the computer awake, so close it.
                self.close_output();
                send(&Event::Stopped);
            }
        }
        Ok(())
    }
}

fn report_controls(controls: &AppliedControls) {
    send(&Event::Controls {
        volume: controls.volume,
        is_muted: controls.muted,
        delay_ms: controls.static_delay_ms,
    });
}

/// Connect and play until the connection ends, and say why it ended. Controls
/// that change while connected are kept in `shared_settings`, so the next
/// connection starts from them.
pub async fn run(
    shared_settings: &RefCell<Settings>,
    delays: &mut UnboundedReceiver<u16>,
) -> String {
    let settings = shared_settings.borrow().clone();
    let format = match outputs::find(settings.output_id.as_deref()) {
        Ok(output) => output.format,
        Err(message) => return message,
    };
    let connecting = ProtocolClientBuilder::builder()
        .client_id(settings.player_id.clone())
        .name(settings.name.clone())
        .product_name(Some("CastKit".to_string()))
        .manufacturer(Some("CastKit".to_string()))
        .software_version(Some(settings.app_version.clone()))
        .player_v1_support(PlayerV1Support {
            supported_formats: outputs::list_formats(format),
            buffer_capacity: BUFFER_CAPACITY,
            supported_commands: vec!["volume".to_string(), "mute".to_string()],
        })
        .initial_player_state(PlayerState {
            volume: Some(settings.volume),
            muted: Some(settings.is_muted),
            static_delay_ms: Some(settings.delay_ms),
            required_lead_time_ms: Some(REQUIRED_LEAD_TIME_MS),
            min_buffer_ms: Some(MIN_BUFFER_MS),
            supported_commands: Some(vec![PlayerStateCommand::SetStaticDelay]),
        })
        .build()
        .connect(&settings.server_url);
    let client = match tokio::time::timeout(CONNECT_TIMEOUT, connecting).await {
        Ok(Ok(client)) => client,
        Ok(Err(error)) => return format!("Music Assistant could not be reached: {error}"),
        Err(_) => return "Music Assistant did not answer.".to_string(),
    };
    let connection = client.split();
    // Nothing here reads these roles; dropping them stops their delivery.
    drop(connection.artwork);
    drop(connection.visualizer);
    let mut messages = connection.messages;
    let guard = connection.guard;
    let mut playback = Playback {
        session: connection.player.attach_empty(),
        clock_sync: connection.clock_sync,
        output_id: settings.output_id.clone(),
        offered_rate: format.sample_rate,
        decoder: None,
        output: None,
        has_reported_bad_audio: false,
    };
    let mut controls = playback.session.controls();
    send(&Event::Connected);

    let reason = loop {
        tokio::select! {
            changed = controls.changed() => {
                if changed.is_err() {
                    break "The connection to Music Assistant ended.".to_string();
                }
                let applied = controls.borrow_and_update().clone();
                {
                    let mut settings = shared_settings.borrow_mut();
                    settings.volume = applied.volume;
                    settings.is_muted = applied.muted;
                    settings.delay_ms = applied.static_delay_ms;
                }
                report_controls(&applied);
            }
            Some(delay_ms) = delays.recv() => {
                let update = ControlUpdate {
                    static_delay_ms: Some(delay_ms),
                    ..ControlUpdate::default()
                };
                if let Err(error) = playback.session.update_controls(update) {
                    log::warn!("The delay could not be changed: {error}");
                }
            }
            message = messages.recv() => {
                if message.is_none() {
                    break "The connection to Music Assistant ended.".to_string();
                }
            }
            event = playback.session.recv() => {
                let Some(event) = event else {
                    break "The connection to Music Assistant ended.".to_string();
                };
                if let Err(message) = playback.handle(event) {
                    break message;
                }
            }
        }
    };
    let Playback {
        session, output, ..
    } = playback;
    session.shutdown().await;
    drop(output);
    drop(guard);
    reason
}
