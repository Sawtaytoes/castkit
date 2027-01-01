# Cameras fill their cards when printers share a composition

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** Layout
- **Supersedes:** In [automatic compositions reclaim camera letterboxing](2026-10-01-automatic-compositions-reclaim-camera-letterboxing.md), the contained camera image, for two or more printers
- **Superseded by:** None

## Decision

When two or more printers are in one composition, each printer with a camera is a
tile:

1. The camera fills the card to its edges. The card crops the edges of the image
   and never adds black bars.
2. Under it stand a thin progress line and one row: percentage, time left, job,
   Pause, and Stop.
3. Jobs that start with the same words show only the words that differ. The full
   name stays in the title of the text.
4. One panel can stand beside the cameras while the others share the row below.

One printer, a finished or failed print, and a printer without a camera keep the
full card. A camera stays mounted when a card changes its shape, so its video does
not restart when another printer starts or stops.

## Context

The owner said that the two-printer and three-printer screens were "very
constrained" and that the cameras had big black bars. They approved this design
after they saw it with real camera images.

![Three printers](../previews/2026-12-31-three-printers.png)
