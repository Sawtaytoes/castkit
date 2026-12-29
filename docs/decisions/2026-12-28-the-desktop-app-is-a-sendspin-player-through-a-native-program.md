# The desktop app is a Sendspin player, through a native program

Status: Accepted
Date: 2026-12-28
Type: Product
Supersedes: None
Superseded by: None

## Decision

1. **The desktop app can be a Music Assistant player.** It is one switch in the settings window and the tray menu, off on a first launch and remembered once set. No browser tab has to be open; Music Assistant's own app or page is used only to choose the music.
2. **A separate Rust program plays the sound.** `packages/desktop/player` uses the `sendspin` crate, the same library and the same sound layer (`cpal`) as Music Assistant's own desktop app. CastKit starts it while the switch is on and talks to it in JSON lines. The program ships beside the app's archive on every platform.
3. **It asks for 24-bit FLAC at the output's own sample rate,** then falls back to 16-bit and PCM. It plays through the system's mixer (WASAPI shared mode on Windows), not in exclusive mode.
4. **The sync dial is Music Assistant's own delay setting.** Sendspin's `static_delay_ms` goes both ways, so CastKit saves no second offset: a change here shows in Music Assistant, and a change there shows here.
5. **An update does not cut the music.** CastKit does not restart while music plays, however long the computer is idle. This is stricter than the 3-hour wait for [sending audio](2026-11-28-the-desktop-app-updates-itself-and-restarts-when-the-computer-is-idle.md), because here CastKit knows when the sound stops.

## Context

Music Assistant's browser player stops when its tab closes or the browser discards it. Its library, `@sendspin/sendspin-js`, offers the server 16-bit audio only. The owner wanted the player to be CastKit itself, with better quality than a browser, and one sync dial that also changes Music Assistant's.

## Why

- **A native program over a hidden browser window.** A hidden window would keep the 16-bit limit and Chromium's resampler. The Rust library schedules samples against the sound card's own clock.
- **A separate program over a Node native module.** A crash in a sound driver ends the player, not CastKit, and CastKit starts it again. It also needs no rebuild for each Electron version.
- **The released 0.4 library over its unreleased successor.** The successor uses an encrypted connection, but it has no release. The cost: the connection is not encrypted, and it depends on Music Assistant's **Allow older Sendspin devices and apps** option, which is on by default and which Music Assistant says it will remove in a future release.
- **Shared mode over exclusive mode.** The library has no exclusive mode, and exclusive mode silences every other app. A track at the output's own rate is not resampled.

## Consequences

- CastKit must move to the encrypted protocol before Music Assistant removes that option. The encrypted protocol derives the player's id from a key. Moving to it later gives this computer a new player in Music Assistant, so groups must be set up again.
- Building an installer needs Rust. The release workflow builds the program for each platform, and packaging fails when the program is missing.

## Evidence

- Owner request, 2026-12-28: *"we can check a box that makes the machine into a Sendspin player for Music Assistant ... That should also allow us to get higher than 'browser' quality ... I'd like a sync dial that changes the Music Assistant sync dial if possible."*
- Two players, one test server, and a simulated sound card on Linux: the stream was 24-bit FLAC at 48 kHz. Raising the first player's delay by 120 ms moved its recorded sound 120.0 ms earlier, and setting the second to 80 ms from the server left a 40.0 ms gap. In the first seconds after a start the two were up to 19 ms apart while the clocks settled.
- `packages/desktop/src/musicPlayer.test.ts`, `musicPlayerSettings.test.ts`, `musicAssistantDiscovery.test.ts`, and the player's own Rust tests; `scripts/smoke.mjs` turns the switch on and off in the real app.
