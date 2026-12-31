# The desktop app lets the person keep or mute local speakers while sending audio

Status: Accepted
Date: 2026-12-22
Type: Product
Supersedes: In [the desktop app sends this computer's audio as VBAN when the person turns it on](2026-10-23-the-desktop-app-sends-this-computers-audio-as-vban-when-the-person-turns-it-on.md), the statement that the computer's own output is never muted
Superseded by: in part — [the desktop settings show the monitor map, and order pages for this computer](2026-12-30-the-desktop-settings-show-the-monitor-map-and-order-pages-for-this-computer.md)

## Decision

When `@castkit/desktop` captures everything a Windows computer plays (`inputDeviceLabel: null`), the person can choose whether to keep the computer's own speakers playing or mute them while sending:

1. **Saved per-machine setting, off by default.** `pcAudio.isLocalSpeakersMuted` defaults to `false`, so existing installations and saved state files keep playing through the computer's own speakers until the person turns muting on.
2. **Reachable in both the settings window and the tray menu.** On Windows, the settings window shows a **This computer's speakers** segmented control (`Speakers on` / `Mute`) beside **Send this computer's audio**, and the tray menu includes **Mute this computer's speakers while sending** whenever system-audio loopback is selected. Changing the choice while sending restarts capture immediately with the new loopback mode.
3. **Uses Chromium's built-in `loopbackWithMute`, no external audio driver or OS hooks.** Electron's `setDisplayMediaRequestHandler` replies with `audio: "loopbackWithMute"` when muting is on and `audio: "loopback"` when it is off. In-page capture errors and track-ended events stop the capture tracks and close the `AudioContext` directly, and main-process disable, mode switch, timeout, failure, and quit destroy the capture window so Chromium's Windows audio layer closes the loopback stream and restores the previous mute state.
4. **Scoped honestly to Windows system-audio loopback.** On Linux and macOS, and when capturing an input device such as a virtual cable, `loopbackWithMute` does not apply; the settings UI disables `Mute` for input devices and explains why, the tray menu hides the checkbox, and the sending status text never claims local speakers are muted unless loopback muting is actually active.
5. **Driver caveat stated in the UI and documentation.** Some Windows audio drivers apply endpoint mute upstream of the WASAPI loopback tap, which also silences the captured stream. Because paused media legitimately produces silent PCM chunks, CastKit does not abort capture on silence; instead, the settings UI and README explain the caveat and how to switch back to `Speakers on`.

## Context

When a computer sends its audio to a room speaker over VBAN, Music Assistant buffers the stream by about 1 to 2 seconds. If the computer's own speakers stay on, anyone within earshot of both hears an echo. On the other hand, sometimes the person wants the computer's speakers to keep playing, or uses a driver where muting silences loopback. Making the choice switchable per session lets the person decide each time without installing Voicemeeter or a virtual audio driver.

## Why

- **Matches the owner's stated preference.** When offered fixed keep-playing, always-mute, or delayed local playback, the owner asked for the choice to stay optional so they can pick each time.
- **No external drivers or OS-level volume hooks.** Electron's `loopbackWithMute` uses Chromium's existing WASAPI loopback path and restores the endpoint's previous mute state when the stream closes.
- **Safe defaults and clean teardown.** Existing state files load with `isLocalSpeakersMuted: false`, in-page capture errors and track-ended events release their tracks and `AudioContext` immediately, and main-process disable, timeout, mode switch, and quit destroy the capture window so Chromium tears down the loopback stream.

## Evidence

- Owner preference recorded in a private chat (2026-12-03), answering what the computer's own speakers should do while a room plays: *"I want that to be optional for me. I can choose which."*
- `packages/desktop/src/pcAudioSettings.test.ts`, `packages/desktop/src/pcAudioSender.test.ts`, `packages/desktop/src/appMenus.test.ts`, and `packages/desktop/src/desktopState.test.ts` cover persistence, Windows `loopback` vs `loopbackWithMute` selection, live switching, teardown on disable/timeout/stop, input-device scoping, and tray menu controls.
- Before/after settings window screenshots in `docs/images/` verify wide light, wide dark, narrow, muted, and input-device states with zero control shift when toggling.
