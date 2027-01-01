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
5. All tiles on a screen have the same width, so their text and buttons are the
   same size. Three tiles are never two and a wide one.

One printer, a finished or failed print, and a printer without a camera keep the
full card. A camera stays mounted when a card changes its shape, so its video does
not restart when another printer starts or stops.

## Context

The owner said that the two-printer and three-printer screens were "very
constrained" and that the cameras had big black bars. They approved this design
after they saw it with real camera images.

## Why

A printer camera shows more room than print. Its edges matter less than the size
of the picture, and black bars take the most space exactly where cards are small.
The remaining facts are the ones a person checks from a distance.

## Evidence

The owner said: "We could do better about making the cameras fit nicer without all
those black bars." After the mock-ups with two and three printers: "Great! YES!". Source: a private chat (its ID is kept in the private project notes).

![Three printers](../previews/2026-12-31-three-printers.png)
