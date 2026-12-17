# ESPHome RGB565 frames are dithered, with neutral grays

Status: Accepted
Date: 2026-12-17
Type: Product behavior
Supersedes: None
Superseded by: None

## Context

The ESPHome remote-display receivers (the WT32-SC01 Plus and the Hosyond
ES3C50P) are RGB565 panels: 5 bits of red, 6 of green, and 5 of blue. The
encoder truncated each 24-bit pixel to those bits. On the 800 x 480 panel, the
dark glow behind the Now Playing idle screen showed wide, visible bands, and
grays looked green. The maintainer asked for higher color output and for the
green tint to be calibrated out. The panel's parallel bus carries 16 data
lines, so the hardware cannot show more than RGB565.

The tint comes from the truncation. The panel ties the unused low data bits to
ground, so a red or blue level q shows as 8q and a green level q as 4q.
Truncation loses up to 7 levels of red and blue but only 3 of green, so every
gray leans green. Gray 12 showed as red 8, green 12, and blue 8: half again as
much green in the darkest areas.

## Decision

`encode_frame` uses a new `receiver_rgb565` quantizer. Red and blue round to the
nearest level the panel shows. Green absorbs the mean rounding error of red and
blue, so every gray comes out with green at exactly twice the red level and
shows as neutral. White is `0xFFDF` (248, 248, 248), not `0xFFFF`.

An 8 x 8 tile whose pixels vary gets a screen-anchored 4 x 4 Bayer ordered
dither on the same levels, so its average equals the source level and
gradients do not band. A flat tile rounds exactly. Any width and height work;
the last partial tile is padded and cropped.

Dither noise compresses worse. When the dithered frame's base64 length would
exceed the receiver's buffer (`scaled_encoded_capacity`), the frame is sent
undithered with the same neutral rounding, so no frame the receiver accepted
before is refused now. The Presto keeps its own measured quantizer
(`dithered_rgb565`), byte for byte. Server-streamed camera frames keep their
own encoder.

## Why

An ordered dither mixes two neighboring levels in a fixed pattern, so a
gradient reads as a smooth ramp instead of steps. The threshold grid is
anchored to screen coordinates, so an unchanged picture encodes to the same
bytes in every frame and never shimmers. Flat tiles keep exact colors, which
keeps text and UI fills crisp and keeps zlib's long runs. Tying green to the
red and blue error fixes the tint at its source, so the receiver needs no
per-device color setting.

## Evidence

The maintainer, viewing the Now Playing idle screen on the 800 x 480 panel:
"'Nothing Playing' screen is very low-bit. Can we get a higher bit output?"
and then "The green has a green tint too. Is it possible to calibrate it?" A
synthetic full-screen 800 x 480 radial glow encodes to 8,400 bytes truncated
and 36,808 bytes with this quantizer, well under the receiver's 400,000-byte
frame buffer at that size. The codec tests check the dithered gradient, the
flat fill, neutral grays at all 256 levels (flat and dithered), the dithered
average, odd widths, the overflow fallback, and repeatable output.
