# The desktop app updates itself, and restarts when the computer is idle

Status: Accepted
Date: 2026-11-28
Type: Platform
Supersedes: None
Superseded by: None

## Decision

1. **A Windows copy installed by `Setup.exe` updates itself from the `desktop-v*`
   GitHub releases.** It uses the fleet's shared module, `startSelfUpdate` from
   `@charcuterie/server/electron`
   ([Charcuterie decision](https://github.com/Sawtaytoes/charcuterie/blob/master/docs/decisions/2026-11-28-desktop-apps-update-themselves-through-the-shared-electron-subpath.md)).
   Image Viewer uses the same module. The module checks a minute after start (ten
   minutes after the first start following an install) and every four hours. It reads
   the release list with up to three anonymous GitHub API requests, downloads the newest
   release's `RELEASES` file and full package itself, checks the package's hash, and
   hands it to Electron's built-in Squirrel updater from a local folder. Squirrel sends
   no request of its own, so no package name, version, or processor type leaves the
   computer.
2. **Every desktop release uploads Squirrel's `RELEASES` file and the full `.nupkg`.**
   The publish job fails when either is missing, when `RELEASES` does not list
   `castkit-<version>-full.nupkg`, or when the package's size or SHA-1 differs from
   what `RELEASES` states. A release without `RELEASES` is never offered to an installed copy.
3. **CastKit restarts into a downloaded update when nobody is using the computer.**
   That is 15 minutes with no keyboard or mouse input, or a locked session (Windows'
   lock notification; a screen saver, which may end without a sign-in, does not count).
   While CastKit sends this computer's audio (VBAN), it waits for 3 hours with no
   input, locked or not. Quitting and starting CastKit also applies the update.
4. **macOS, Linux, and the Windows `.zip` stay manual.** The module fetches nothing
   there. macOS needs a signed app; Electron has no Linux updater; Squirrel updates
   only what its installer made.
5. **Copies older than 0.5.0 need one manual install.** They contain no updater.

## Context

On 2026-11-28 the owner asked: *"Does CastKit not auto-update? I'd like it and
Image-Viewer to auto-update themselves when a new release comes out. ... The same
code would be shared in both."* Until then the README said desktop updates were
manual, and the release published only what a person downloads; the `RELEASES` file
and `.nupkg` stayed in workflow artifacts.

## Why

- CastKit runs in the notification area for weeks. An update that waited for the next
  start would wait for the next reboot, so CastKit has to restart itself.
- A restart closes every CastKit window for a few seconds, and a window that returns can
  take the focus. Waiting for idle input or a lock keeps that away from a person using
  the computer.
- No input is not the same as nobody listening. A film can play for two hours with no
  input, and a restart cuts the VBAN stream, so audio sending waits longer. Music can
  also play behind a lock screen, so a lock does not shorten that wait.
- The shared module and its GitHub-only design are chosen in the Charcuterie record.

## Evidence

- Owner request, 2026-11-28.
- `src/selfUpdateRestart.test.ts` covers the restart rule.
- The end-to-end check, `.github/workflows/desktop-self-update-check.yml` run on a
  Windows runner from 0.5.0 to the next release, is pending until both releases exist.
  Its run is linked on the pull request that added this.
