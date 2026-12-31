# CastKit desktop app

`@castkit/desktop` is an Electron app that shows CastKit pages in their own
windows on a desktop PC. Each window shows one page from your CastKit server
and remembers, across restarts:

- which monitor it is on and where;
- whether it is fullscreen;
- its zoom, separately for every view it shows.

Each window is a **virtual device** with a stable id. It is the desktop
equivalent of a kiosk panel. See the
[decision record](../../docs/decisions/2026-10-12-the-desktop-app-is-an-electron-shell-whose-windows-are-virtual-devices.md).

## Install

Builds for Windows, Linux, and macOS are published as one GitHub release per
version, tagged `desktop-v<version>`.

- **Windows:** download `CastKit-<version>.Setup.exe` and run it. The
  installer needs no administrator rights; it installs for the current user
  and adds a Start menu shortcut. The `win32` `.zip` runs without installing.
- **Linux (Debian, Ubuntu):** install the `.deb` for your machine,
  `castkit_<version>_amd64.deb` or `castkit_<version>_arm64.deb`, for example
  with `sudo apt install ./castkit_<version>_amd64.deb`. It adds CastKit to the
  applications menu and a `castkit` command. The `linux` `.zip` runs without
  installing, but on Ubuntu 24.04 and later an unzipped build cannot start its
  sandbox, so use the `.deb` there.
- **macOS:** download the `darwin-arm64` `.zip` for Apple silicon or the
  `darwin-x64` `.zip` for an Intel Mac, unzip it, and move **CastKit** to
  Applications. The app is **not signed** with an Apple Developer ID, so macOS
  refuses the first start of a downloaded copy. Remove the download mark once,
  in Terminal:

  ```sh
  xattr -dr com.apple.quarantine /Applications/CastKit.app
  ```

The app runs from the notification area (system tray; the menu bar on macOS).
On Windows and Linux, click its icon to open the settings window, and
right-click it for the tray menu. Some Linux trays, such as GNOME's, open the
menu on a left click instead; choose **Server and settings…** there. On macOS a
click opens the menu.
Closing every window does not quit it; use **Quit CastKit** in the tray menu.
On Linux the tray icon needs a desktop with a system tray: GNOME shows one only
with the AppIndicator extension, which Ubuntu turns on by default. Without a
tray, start CastKit again to bring up the settings window.

On macOS the menu bar at the top of the screen follows the focused window:
**CastKit**, **Edit**, and the focused page window's **Window** menu. A click
on the Dock icon opens the settings window when no window is showing.

## Connect to your server

On the first launch the settings window opens and scans your network for
CastKit servers.

1. Select **Use this server** beside your server. If the scan finds nothing,
   select **Scan again**, or open **Enter an address** and type the address,
   for example `http://castkit.local:8788`.
2. Under **Open new windows on**, select a monitor on the map, and whether the
   window starts fullscreen. The map shows the monitors as they stand. Hold the
   pointer over one to frame the real monitor.
3. Under **Pages on this server**, find the page and select **Open**. The pages
   this computer opens most come first, then the screens, then each screen's
   views under that screen's name, then the views no screen shows. Pages made
   only for small displays, such as a watch, come last: CastKit knows the size
   of each display a screen is assigned to, and a view can store the size it is
   made for (**Intended viewport** in the view editor). Type in the search box
   to filter the list.
   A page the list does not show, such as a `/d/<id>` device page, opens
   under **Open a page by its address**.

The scan tries `castkit.local` and `castkit`, then every address of each
local network (the /24 around this computer's address) on ports 8788 and
8789, and asks each open port whether it is CastKit (`GET /api/identity`).
When the server has a public address (`CASTKIT_PUBLIC_URL`) that answers
from this computer, the app uses that address. A server on another port or
another network is one typed address away.

Open the settings window again with a click on the tray icon (Windows and
Linux), from the tray menu (**Server and settings…**), from a window's menu,
or by starting CastKit again. Changing the server
address keeps every window on the same page of the new server.

The settings window opens where you left it, at the size you left it. The first
time, it opens large enough to show everything, or as large as the monitor
allows.

Only the configured server loads inside the app. A link to any other address
opens in your normal browser.

## Windows and displays

Every window has three menus with the same actions:

- the tray menu, which lists every window;
- the window's menu bar, which appears when you press Alt (in fullscreen,
  where no menu bar shows, Alt opens the window menu in the corner);
- a right click with the mouse inside the window.

| Action | Shortcut |
| --- | --- |
| Fullscreen | F11 |
| Reload | Ctrl+R or F5 |
| Zoom in | Ctrl+= or Ctrl + mouse wheel up |
| Zoom out | Ctrl+- or Ctrl + mouse wheel down |
| Actual size | Ctrl+0 |
| Move to display | menu only |
| Remove window | menu only, or close the window |

**Identify displays** shows each monitor's name on it for three seconds. A
monitor is named by where it stands, such as **Left**, **Center**, or
**Bottom right**, and **Move to display**, the tray menu, and the settings
window use the same names.

At launch each window goes back to its monitor. The app finds the monitor by
its id first. Windows can change display ids after a driver update or when a
monitor is plugged in again, so the app then looks for the same monitor name
and position, then the same name and size. If the monitor is not connected,
the window opens on the primary display, and it goes back by itself when the
monitor is connected again.
Disconnecting a monitor while CastKit is running preserves that placement too.
If a monitor returns with a different id, the saved id of every window on it is
updated, open or closed.

Closing a window with its X button keeps it, closed, with its page, monitor,
zoom levels, and sign-in. Open it again from the tray menu (**Open window**),
from **Your windows** in the settings window, or by starting CastKit again,
which opens every closed window. **Remove window** forgets a window for good.
Quitting the app keeps every window for the next launch.

## Zoom per view

Chromium keeps one zoom level per site, so in a browser every CastKit page
shares one zoom. In this app each window has its own browser session, and the
app saves a zoom level for every view a window shows. A screen that switches
from its agenda view to its music view switches zoom with it.

The sign-in is shared: a PIN typed in one window unlocks every window, and a
new window starts signed in. The app copies the server's sign-in cookie
between the windows' sessions; zoom stays separate.
Sign-in stays with its server when the server address changes. Removing a window
does not sign out the other windows.

The current page address, including its query and fragment, is saved as you
navigate, so reopening the app returns to the page you last used.

## Updating

**Windows, installed with `Setup.exe`: CastKit updates itself.** A minute
after it starts (ten minutes after the first start following an install), and
every four hours after that, it reads the list of `desktop-v<version>` releases
from GitHub. When the newest one is newer, CastKit downloads that release's
`RELEASES` file and full package, checks the package's size and SHA-1, and
hands it to Windows' built-in Squirrel updater from a local folder. Squirrel
installs it beside the running version. CastKit then restarts into the new version when nobody is using the
computer: after 15 minutes with no keyboard or mouse input, or when the
session is locked. While it is sending this computer's audio, it waits for 3
hours with no input instead, so a film's sound is not cut. It never restarts
while it plays music from Music Assistant. Quitting and
starting CastKit yourself also starts the new version. Windows, zoom levels,
and sign-in are kept.

The release list is up to three anonymous requests to `api.github.com`, and
the download is two plain requests to the release on `github.com`. None
carries an account, a cookie, an identifier, or the installed version, and
Squirrel itself sends nothing. No other service is involved. Once an update
is installed, CastKit stops checking until it restarts.

**Everywhere else, updates are manual.** Download the latest desktop release
and install the newer Linux package, or replace the extracted app on macOS
and on a Windows `.zip` copy. macOS installs an update only into an app
signed with an Apple Developer ID, which CastKit is not; Electron has no
updater on Linux; and Squirrel can update only a copy its `Setup.exe`
installed. An installed copy older than 0.5.0 has no updater, so run the
0.5.0 (or newer) `Setup.exe` once by hand.

Updating the CastKit server updates its pages; it does not replace the
installed desktop app.

## Launch at login

Turn on **Launch at login** in the tray menu. It is off until you turn it on.

- **Windows:** the installed app starts through the stable `CastKit.exe` launcher
  beside `Update.exe`, so the setting survives updates. Older updater commands
  are repaired when the app starts. The checkbox also reflects whether Windows
  has disabled the startup entry in Task Manager or Settings.
- **macOS:** CastKit is added to the user's login items.
- **Linux:** Electron's login items do not cover Linux, so CastKit writes
  `~/.config/autostart/castkit.desktop` (under `$XDG_CONFIG_HOME` when set),
  which every XDG desktop starts at sign-in. It names the running executable,
  so turn the setting off and on again after moving an unzipped build.

## Play Music Assistant on this computer

CastKit can make this computer a [Sendspin](https://www.sendspin-audio.com/)
player for Music Assistant. No browser tab has to stay open: use the Music
Assistant app or any browser only to choose the music. It is off until you
turn it on.

1. In the settings window, under **Play Music Assistant here**, turn on **Make
   this computer a player**, or turn on **Play Music Assistant on this
   computer** in the tray menu. CastKit looks for Music Assistant on this
   network. If it finds none, open **Sound output, name, and address** and
   enter the address.
2. In Music Assistant, choose the player with this computer's name. You can
   add it to a group with other Sendspin players.

**Quality.** Music Assistant's browser player receives 16-bit audio. CastKit
asks for FLAC at 24-bit, at the sample rate of the sound output, so Windows
does not have to change the rate. To play 96 kHz music at 96 kHz, set that
format for the output in the system's sound settings. The line under the switch
shows what is playing now. The sound goes through the system's mixer, like
every other app's; CastKit does not take over the output (WASAPI exclusive
mode).

**Sync.** CastKit follows Music Assistant's clock, but it cannot know every
delay after it, such as the one in a USB amplifier or a television. If this
computer sounds later than the other speakers, raise **Sync delay** until they
match. It is the same setting as the player's delay in Music Assistant, and a
change in one shows in the other. The delay can only make this computer play
earlier. If it already sounds too early at 0 ms, raise the delay of the other
speakers instead.

The switch, the delay, and the output are remembered across restarts, and
CastKit connects again by itself when Music Assistant restarts or the computer
wakes. An update waits until the music here stops before it restarts CastKit.

The connection to Music Assistant is not encrypted. It needs **Allow older
Sendspin devices and apps** in Music Assistant's Sendspin provider, which is on
by default. Music Assistant says it will remove that option in a future
release; CastKit needs a newer Sendspin library before then.

## Send this computer's audio

CastKit can send what this computer plays to Music Assistant, which then
plays it on any of its speakers or groups. It is off until you turn it on,
and nothing is captured or sent while it is off.

The audio goes as a [VBAN](https://vb-audio.com/Voicemeeter/vban.htm) stream
(16-bit PCM, 48 kHz, stereo) to Music Assistant's **VBAN Receiver** plugin.
By default, this computer's own speakers keep playing as before; on Windows,
when capturing everything this computer plays, you can turn off **Keep playing
on this computer too** in the settings window, or turn on **Mute this
computer's speakers while sending** in the tray menu. Chromium mutes the default Windows output for the duration of the capture and restores its previous mute state when
sending stops, fails, or CastKit quits. Some Windows audio drivers apply
output mute upstream of the loopback tap and silence the sent stream as
well; if the room goes quiet, turn **Keep playing on this computer too** back on. The room
plays the same audio about 1 to 2 seconds later, because Music Assistant
buffers it. That delay makes it a fit for music and video sound in another
room, not for games or for lip-sync in the same room.

1. In the settings window, under **Send this computer's audio**, open **Where
   to send, and what to capture**. Enter the address of the computer that runs
   Music Assistant, and change the port or the stream name if you need to.
   Select **Save**.
2. Under **Capture from**, choose what to send:
   - **Everything this computer plays** (Windows only): every app's sound,
     including notifications.
   - **An input device**: a microphone, a line-in, or a virtual cable. With
     [VB-CABLE](https://vb-audio.com/Cable/) installed, Windows has a
     "CABLE Input" playback device; send one app to it in Windows' volume
     mixer, choose **CABLE Output** here, and only that app's sound goes to
     the room.
3. In Music Assistant, add a **VBAN Receiver** plugin with the values that
   **Set up Music Assistant** lists: the same port and stream name, this
   computer's address as the sender, `S16LE`, `48000`, and `2` channels.
4. Turn on **Send this computer's audio**, here or in the tray menu.
5. In Music Assistant, select a speaker or a group, open **Browse**, and play
   the VBAN Receiver. Do not play it on a group that contains this computer,
   or the audio loops back to itself.

The tray menu shows what sending is doing under the switch. If the capture
stops, for example because the device was unplugged, CastKit tries again
every 5 seconds for as long as the switch is on. If startup produces no audio
chunks within 15 seconds, CastKit releases that capture and retries too; silent
audio chunks count as a working capture. The switch is remembered
across restarts.

## Where settings are stored

Everything is in one file, `desktop-state.json`, in the app's user data
folder: `%APPDATA%\CastKit` on Windows, `~/.config/CastKit` on Linux, and
`~/Library/Application Support/CastKit` on macOS. The file is written atomically. If it
cannot be read, the app moves it to `desktop-state.json.corrupt` and starts
with no windows. Set `CASTKIT_DESKTOP_STATE_FILE` to use another file, for
example to test.

## Develop

```sh
pnpm install
pnpm --filter @castkit/desktop exec install-electron   # Electron's binary; not part of pnpm install
pnpm --filter @castkit/desktop start                    # build and run
pnpm --filter @castkit/desktop test                     # unit tests
pnpm --filter @castkit/desktop make                     # installers into packages/desktop/out/make
```

`scripts/build.mjs` bundles the main process and both preloads into `dist/`
with esbuild, builds the settings page (React with `@charcuterie/ui`) with Vite
from `vite.settings.config.ts`, and renders the app icons from CastKit's mark.
The packaged app contains only `package.json` and `dist/`, with the music player
beside them.

The music player is a separate native program, written in Rust, in `player/`.
CastKit starts it while the player is turned on, sends it commands as JSON
lines, and reads its events the same way. Build it before `make`:

```sh
pnpm --filter @castkit/desktop build:player   # needs Rust; on Linux also libasound2-dev
```

Without it the app still runs, and turning the player on says the program is
missing. `CASTKIT_DESKTOP_PLAYER_FILE` names another program, for tests.

The release workflow (`.github/workflows/desktop-release.yml`) builds every
platform on its own runner: Windows (Squirrel installer and `.zip`), Linux
(`.deb` and `.zip`, x64 and arm64), and macOS (`.zip`, arm64 and x64). A push
of a `desktop-v<version>` tag publishes one release with all of them; a manual
run with a version does the same; a pull request that changes this package
only builds and uploads them as workflow artifacts. `make` here builds only for
the machine it runs on; a `.deb` needs `dpkg`, and the macOS build must run on
a Mac, because `codesign` re-signs the fused Electron binary.

## Security

Every page window runs with `contextIsolation`, `sandbox`, and no Node
integration. Its preload exposes nothing to the page; it only reports which
view is on screen. Pages cannot open new windows or attach `<webview>`, and
the only permission granted is fullscreen for the configured server. The
packaged app has Electron's fuses set so it cannot run as plain Node and loads
only from its integrity-checked archive.
