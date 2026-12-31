# The desktop settings show the monitor map, and order pages for this computer

Status: Accepted
Date: 2026-12-30
Type: Product
Supersedes: In [the desktop app finds CastKit servers by scanning, and groups pages by screen](2026-10-13-the-desktop-app-finds-castkit-servers-by-scanning-and-groups-pages-by-screen.md), the order of the page list in point 3. In [the desktop app lets the person keep or mute local speakers while sending audio](2026-12-22-the-desktop-app-lets-the-person-keep-or-mute-local-speakers-while-sending-audio.md), the segmented control and its two labels in points 2, 4, and 5
Superseded by: None

## Decision

1. **A monitor is chosen on a map** (Charcuterie's `DisplayMap`), and is named by where it stands: "Left", "Center", "Bottom right". The menus, the window list, and the identify overlay use the same names. The numbers are gone.
2. **The settings window opens where it was left**, at the size it was left. The first time, it is 1520 x 1200 or 92% of the monitor, whichever is smaller. A window too short for every panel scrolls as a page.
3. **The page list is ordered for this computer.** The pages it opens most come first (at most six, counted on this computer, and including the pages of its windows). Pages made only for small displays come last, under "Made for small displays".
4. **`GET /api/views` carries `displaySizes`** for each page: a view's intended viewport, or the sizes of the displays a screen is assigned to. It carries sizes only. Which displays exist stays behind the management PIN.
5. **A page is "small" when every one of its sizes is under 480 pixels on the shorter side.** A view without a size of its own takes this from the screens that show it. This orders a list and nothing else; [resolution alone still never assigns a viewing profile](2026-10-06-display-targets-document-viewing-context-and-purpose.md).
6. **The speaker choice is a switch, "Keep playing on this computer too"**, with a sentence that says what the person hears in its present position. The saved setting and the tray item do not change.
7. **A window's monitor is found the way placement finds it**, by id, then by name and position. An open window shows the monitor it is on. CastKit counts how many monitors of one name and size were connected at once. While one of them is missing, name and size alone do not find a monitor that stands in another place, so unplugging one of two monitors of one model leaves its windows' saved place alone. Name and exact place still do. It counts instead of comparing ids, because Windows can give a monitor's id to another one. The count starts again when CastKit does.

## Context

The list named monitors by model and by a number that did not match the one Windows shows. Two monitors of one model looked the same. The window opened at a fixed 1040 x 840 every time, where six monitors covered the Fullscreen checkbox and the window list. Windows can give a monitor a new id; placement handled that, but the list compared ids only and said "Monitor not connected" for a window that was open.

## Why

- A person knows where each monitor is, and the operating system already gives the app that arrangement.
- "Speakers on" and "Mute" did not say whose speakers, or when.
- The server already knew the sizes, so ordering needs no new setting to fill in.

## Evidence

Maintainer, 2026-12-30:

> Lots of it doesn't fit on the screen […] Does it remember the window position and size I've chosen? This choice of windows could also show the monitor layout […] This isn't clear what it does. "Speakers on" and "mute"? What? What do those mean?

> It would also be good to sort to the top, things I commonly open or might wanna use on my desktop.

> I'm not sure if CastKit has info on preferred screen sizes or device types. […] Having that metadata could be useful

- Desktop: `displayMatching.ts`, `settingsWindowPlacement.ts`, `pageOpens.ts`, `settings/DisplayPicker.tsx`, `settings/pageGroups.ts`, `settings/PcAudioPanel.tsx`, with colocated tests, and `scripts/smoke.mjs`.
- Server: `listScreenDisplaySizes` in `platform.ts`, and `platformRoutes.ts`.
