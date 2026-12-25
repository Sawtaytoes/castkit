# Now Playing on a landscape gray panel uses a gray art column, and only its art is dithered

- **Status:** Accepted
- **Date:** 2026-12-22
- **Type:** Product behavior / View layout
- **Supersedes:** None
- **Superseded by:** [A portrait panel stacks Clock (Agenda) and Now Playing](2026-12-24-a-portrait-panel-stacks-the-agenda-and-now-playing.md), for portrait panels only

## Decision

`Now Playing (Dashboard)` has two layouts.

- **A landscape panel that paints a gray, above the compact size** (`rule` tone is
  not `null`, width greater than height, width at least 400 px, height above
  200 px) gets the
  **gray art column**: a column filled with the `rule` gray down the left edge
  holds the album art, the time, and a weekday pill with a short date. The
  clock's colon and a/p are `secondaryText`, as on the Clock (Agenda) header.
  The track takes the paper side in two rows that match the column:
  - Beside the cover: the title in black, then the artist in `secondaryText`,
    centered on the cover's height.
  - Beside the clock: a short rule in the column's gray, then the album in
    regular weight and ink, centered on the clock and date.
  The title, the artist, and the album may each wrap to two lines, and a line
  that needs more ends with an ellipsis.
  Without art, the title, artist, rule, and album stack as one centered block.
- **Only the album art is dithered.** A Now Playing frame is quantized with
  `threshold`, the same crisp mode the text-only views use, except the art's
  own rectangle, which keeps the panel's dither algorithm. A frame without art
  is crisp all over.
  The render service finds that rectangle by rendering the view again with
  the art swapped for a flat probe color.
- **Every other panel** keeps album art beside the track with a footer strip.
  Above the compact size the footer shows a weekday pill and a short date
  ("TUE" "Dec 22") on the left and the time on the right, so it always fits on
  one line. A compact panel keeps the plain date string.

## Context

On an 800x480 four-gray panel the footer's long date, "Tuesday, December 22",
wrapped onto a second line, with the time beside the first line. The artist
was cut off with an ellipsis, the album shrank to the 15 px floor, and every
line was solid black, so the panel's two grays went unused. The long date
wraps the same way on an 800x480 Spectra 6 panel.

## Why

The owner was shown served mockups at the panel's true 800x480 size: the
current frame, a clock header like Clock (Agenda), a one-line footer, and the
gray art column. The owner chose the gray art column: "C looks neat! ... I'd
like to try it." The owner also noted that the other two options are close to
the design the small pHAT already had, and said that the one-line footer
might be better of those two. That footer is what panels without a gray now
get.

The column uses the `rule` tone because it is the lightest gray that the
panel paints exactly (144 on four grays, 153 on sixteen), so the fill never
dithers. Black text at the column's sizes stays legible on it. The owner was
not sure the column will look good with every album cover, so this is a
trial: if a cover reads poorly against it, revisit the fill rather than the
track side.

The owner then refined the track side from real renders:

- The album blended into the title and the artist. The owner chose a rule
  above it and the album "being black again. Doesn't need to be bold."
- The owner asked to align the track with the cover instead of the whole
  panel, and chose "centered on the art" over "top edge level with the art".
- That left open space under the artist, so the owner suggested moving the
  album down into it.

The owner also asked to keep text in the crisp mode that the text-only views
use and to dither only the image. Error diffusion is for tone that a palette
cannot paint, which only the cover holds; on text it scatters stray dots along
every glyph edge.

## Evidence

- Owner, chat, 2026-12-22: "C looks neat! Now sure how good it'll be for all
  art, but I'd like to try it. A and B are essentially the same kinda design
  the 2.1" Inky pHAT display had. I think B might be better? All are better
  than what we have today"
- Owner, chat, 2026-12-22: "I think the rule in 1 is good, and 3 might be
  good, but I think the line is better plus the album text being black
  again. Doesn't need to be bold. Let's try mixing the two"
- Owner, chat, 2026-12-22: "Do we also wanna align the song name/artist with
  the album art and not the entire right side maybe?", then chose "Centered
  on the art".
- Owner, chat, 2026-12-22: "Now I wonder what it would be like to move the
  album name further down into that whitespace?"
- Owner, chat, 2026-12-22: "Can we do partial on that? Everything is in the
  fine-grain text mode except the one image we put on the screen?"
- Story: `Views/Now Playing (Dashboard)` "Four-gray (800x480) — gray art
  column".
- Tests: `packages/views/src/NowPlayingDashboard.test.ts`,
  `packages/core/src/pipeline/quantize.test.ts`
  (`quantizeRgbaWithDitherRegions`),
  `packages/render/src/imageProbe.test.ts`,
  `packages/render/src/renderDeviceImage.test.ts`, and
  `packages/server/src/render/renderService.test.ts`.
