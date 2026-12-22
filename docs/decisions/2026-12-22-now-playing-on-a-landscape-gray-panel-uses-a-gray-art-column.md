# Now Playing on a landscape gray panel uses a gray art column

- **Status:** Accepted
- **Date:** 2026-12-22
- **Type:** Product behavior / View layout
- **Supersedes:** None
- **Superseded by:** None

## Decision

`Now Playing (Dashboard)` has two layouts.

- **A landscape panel that paints a gray, above the compact size** (`rule` tone is
  not `null`, width greater than height, height above 200 px) gets the
  **gray art column**: a column filled with the `rule` gray down the left edge
  holds the album art, the time, and a weekday pill with a short date. The
  track takes the paper side. The title is black. The artist and the album are
  `secondaryText`, and each may wrap to two lines instead of truncating. The
  clock's colon and a/p are `secondaryText`, as on the Clock (Agenda) header.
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

## Evidence

- Owner, chat, 2026-12-22: "C looks neat! Now sure how good it'll be for all
  art, but I'd like to try it. A and B are essentially the same kinda design
  the 2.1" Inky pHAT display had. I think B might be better? All are better
  than what we have today"
- Story: `Views/Now Playing (Dashboard)` "Four-gray (800x480) — gray art
  column".
- Tests: `packages/views/src/NowPlayingDashboard.test.ts`.
