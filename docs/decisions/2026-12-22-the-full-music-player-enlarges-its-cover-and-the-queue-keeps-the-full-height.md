# The full music player enlarges its cover, and the queue keeps the full height

- **Status:** Accepted
- **Date:** 2026-12-22
- **Type:** Layout / Interaction
- **Supersedes:** None; extends [compact music uses spare room and opens the full player](2026-10-27-compact-music-uses-spare-room-and-opens-the-full-player.md)
- **Superseded by:** None

## Decision

1. **Selecting the cover in the full Music Player enlarges it** over the whole
   display, in the same lightbox the printer pictures use. Selecting it again,
   Close, or Escape returns to the player. A display without input, or a track
   without a cover, shows a plain picture with no control.
2. **"Back to overview" takes no height from the queue.** Side by side, it sits
   at the top of the player's own column and the Queue / Lyrics panel starts at
   the top of the view. In the wide-waveform layout it sits beside the header.
   It stacks above the player where the player is too narrow for that: 720 px
   or less side by side, and 960 px or less in the wide-waveform layout.
3. **The current track's cover is requested at 1024 px**, the largest size Music
   Assistant's image proxy serves. Queue rows stay at 256 px.

The compact card is unchanged: selecting its cover still opens the full player.
The Now Playing view is also unchanged: its artwork is play/pause.

## Context

Selecting the cover in a compact card opens the full player, but selecting the
cover there did nothing. The way back had its own row above both columns, which
cost the queue about 52 px, more than one track, on a 600 px display.

## Why

The first selection makes the cover larger, so a second one is expected to do
the same. The left column has room for the way back; the queue uses every pixel
of its height for complete rows. A 256 px cover is blurred at the enlarged size.

## Evidence

Owner request, 2026-12-22:

> when I click on album, it brings me to the song player screen. But when I click the album art here, it doesn't make it larger.

> the Back to Overview takes up the whole heading. The queue/lyrics could still fill the height.

`packages/slatecast/src/views/MusicArtwork.test.tsx` covers enlarging, closing,
and the cases without a control. `MusicPlayer.platform.test.tsx` covers the
geometry of both layouts and the narrow window. `e2e/compactMusic.spec.ts` runs
both against the real server in four windows.
