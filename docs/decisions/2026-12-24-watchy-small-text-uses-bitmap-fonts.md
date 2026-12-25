# Watchy small text uses bitmap fonts, and binary dots are one solid shape

- **Status:** Accepted
- **Date:** 2026-12-24
- **Type:** Presentation / owner choice
- **Supersedes:** [Horizontal binary rows](2026-10-06-watchy-binary-rows-read-most-significant-bit-first.md), circle size, spacing, and position only
- **Superseded by:** None

## Decision

- Labels, event names, event times, and dates on the watch's own pages use Helvetica Bold
  **bitmap** fonts at 20, 18, and 25 pixels. The files are in `device-client/esphome/fonts/`.
- The clock digits, the points page's initials, and its totals stay Roboto Black. The a or p
  beside the digital clock (22 pixels) and very long point totals (28 pixels) stay Roboto Bold.
- A binary dot is one filled disc with a radius of 10 pixels. An unset bit has a disc with a
  radius of 8 pixels cut out of it, which leaves a ring two pixels wide. Dots are 26 pixels
  apart, from x=40 to x=170, at y=54 and y=88.
- The divider is two pixels thick at y=112 on both clocks.

## Context

The event name used Roboto Regular at 18 pixels. At one bit per pixel its strokes were one
pixel wide and uneven, and the owner could barely read it on the panel. A filled dot was a
ring with a radius of 9 around a disc with a radius of 8. Those two shapes do not meet on the
diagonals, so white specks showed inside each filled dot.

## Why

A bitmap font places every pixel by hand for one size, so strokes keep an even width without
anti-aliasing. The owner compared Atkinson Hyperlegible, Helvetica Bold bitmaps, Terminus,
Jersey, and Pixelify Sans, all drawn with FreeType's one-bit mode as ESPHome draws them,
and chose the Helvetica bitmaps. Cutting a hole in a disc cannot leave gaps, because only one
edge is drawn.

## Evidence

- The owner's photo of the panel showed the specks and the thin strokes.
- ESPHome 2026.12.2 compiled the package with the three BDF files.
