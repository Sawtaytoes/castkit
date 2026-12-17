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
helper accepts any width and height; it pads the last partial tile and crops
it off. An 8 x 8 tile whose pixels vary is dithered. A flat tile keeps the
exact truncated color.

Dither noise compresses worse than truncation. When the dithered frame's base64
length would exceed the receiver's buffer (`scaled_encoded_capacity`), the
frame is sent truncated instead, so no frame the receiver accepted before is
refused now. Server-streamed camera frames keep their own encoder.

## Why

An ordered dither mixes two neighboring levels in a fixed pattern, so a
gradient reads as a smooth ramp instead of steps. The threshold grid is
anchored to screen coordinates, so an unchanged picture encodes to the same
bytes in every frame and never shimmers. Flat tiles keep exact colors, which
keeps text and UI fills crisp and keeps zlib's long runs, so frame size grows
only where the picture already varies.

## Evidence

The maintainer, viewing the Now Playing idle screen on the 800 x 480 panel: "'Nothing
Playing' screen is very low-bit. Can we get a higher bit output?" A synthetic
full-screen 800 x 480 radial glow encodes to 8,400 bytes truncated and 40,948 bytes
dithered, well under the receiver's 400,000-byte frame buffer at that size. The codec
test `test_an_esphome_receiver_dithers_gradients_and_keeps_flat_fills_exact` checks the
gradient, the flat fill, and repeatable output.
