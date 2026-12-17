# ESPHome RGB565 frames use the Presto ordered dither

Status: Accepted
Date: 2026-12-17
Type: Product behavior
Supersedes: None
Superseded by: None

## Context

The ESPHome remote-display receivers (the WT32-SC01 Plus and the Hosyond
ES3C50P) are RGB565 panels: 5 bits of red, 6 of green, and 5 of blue. The
encoder truncated each 24-bit pixel to those bits. On the 800 x 480 panel, the
dark glow behind the Now Playing idle screen showed wide, visible bands. The
maintainer asked for higher color output. The panel's parallel bus carries 16
data lines, so the hardware cannot show more than RGB565.

## Decision

`encode_frame` passes its pixels through the same tile-masked 4 x 4 Bayer
ordered dither that Presto frames already use. The shared `dithered_rgb565`
helper accepts any width that is a multiple of 8. An 8 x 8 tile whose pixels
vary is dithered. A flat tile keeps the exact truncated color.

## Why

An ordered dither mixes two neighboring levels in a fixed pattern, so a
gradient reads as a smooth ramp instead of steps. The threshold grid is
anchored to screen coordinates, so an unchanged picture encodes to the same
bytes in every frame and never shimmers. Flat tiles keep exact colors, which
keeps text and UI fills crisp and keeps zlib's long runs, so frame size grows
only where the picture already varies.
