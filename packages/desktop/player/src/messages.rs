//! What the desktop app and this player say to each other: one JSON object per
//! line, commands on stdin and events on stdout.

use serde::{Deserialize, Serialize};

/// Everything a connection to Music Assistant needs.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// `ws://<host>:<port>/sendspin`.
    pub server_url: String,
    /// The id Music Assistant keeps this player's settings under.
    pub player_id: String,
    pub name: String,
    pub app_version: String,
    /// `None` follows the system's default output.
    pub output_id: Option<String>,
    pub volume: u8,
    pub is_muted: bool,
    pub delay_ms: u16,
}

#[derive(Debug, Deserialize, PartialEq, Eq)]
#[serde(
    tag = "command",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Command {
    /// Connect with these settings, dropping any connection made before.
    Connect {
        settings: Settings,
    },
    /// Drop the connection and connect again, for example after a sleep.
    Reconnect,
    /// Change the sync delay without interrupting playback.
    SetDelay {
        delay_ms: u16,
    },
    ListOutputs,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Output {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(
    tag = "event",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Event {
    Connecting,
    Connected,
    Playing {
        codec: String,
        sample_rate: u32,
        bit_depth: u8,
        output_name: String,
    },
    Stopped,
    /// Playback or the connection failed; the player keeps trying.
    Failed {
        message: String,
    },
    /// The volume, mute, or delay in effect, whoever changed it.
    Controls {
        volume: u8,
        is_muted: bool,
        delay_ms: u16,
    },
    Outputs {
        outputs: Vec<Output>,
    },
}

/// Write one event as one line. A closed stdout means the desktop app is gone,
/// and reading stdin ends the process then, so a failed write is not reported.
pub fn send(event: &Event) {
    use std::io::Write;
    if let Ok(line) = serde_json::to_string(event) {
        let mut stdout = std::io::stdout().lock();
        let _ = writeln!(stdout, "{line}");
        let _ = stdout.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_commands_the_desktop_app_sends() {
        let connect = r#"{"command":"connect","settings":{"serverUrl":"ws://192.0.2.1:8927/sendspin","playerId":"castkit-1","name":"Desk","appVersion":"0.6.0","outputId":null,"volume":40,"isMuted":false,"delayMs":120}}"#;
        assert_eq!(
            serde_json::from_str::<Command>(connect).unwrap(),
            Command::Connect {
                settings: Settings {
                    server_url: "ws://192.0.2.1:8927/sendspin".into(),
                    player_id: "castkit-1".into(),
                    name: "Desk".into(),
                    app_version: "0.6.0".into(),
                    output_id: None,
                    volume: 40,
                    is_muted: false,
                    delay_ms: 120,
                }
            }
        );
        assert_eq!(
            serde_json::from_str::<Command>(r#"{"command":"set-delay","delayMs":35}"#).unwrap(),
            Command::SetDelay { delay_ms: 35 }
        );
        assert_eq!(
            serde_json::from_str::<Command>(r#"{"command":"list-outputs"}"#).unwrap(),
            Command::ListOutputs
        );
    }

    #[test]
    fn writes_the_events_the_desktop_app_reads() {
        assert_eq!(
            serde_json::to_string(&Event::Playing {
                codec: "flac".into(),
                sample_rate: 96_000,
                bit_depth: 24,
                output_name: "Speakers".into(),
            })
            .unwrap(),
            r#"{"event":"playing","codec":"flac","sampleRate":96000,"bitDepth":24,"outputName":"Speakers"}"#
        );
        assert_eq!(
            serde_json::to_string(&Event::Controls {
                volume: 40,
                is_muted: true,
                delay_ms: 35
            })
            .unwrap(),
            r#"{"event":"controls","volume":40,"isMuted":true,"delayMs":35}"#
        );
    }
}
