# ESPHome RGB565 frames are dithered, with neutral grays

Status: Accepted
Date: 2026-12-17
Type: Product behavior
Supersedes: None
Superseded by: None

## Context

The ESPHome remote-display receivers show RGB565: 5 bits of red, 6 of green,
and 5 of blue. The encoder truncated each 24-bit pixel to those bits. On the
Hosyond ES3C50P's 800 x 480 panel, the dark glow behind the Now Playing idle
screen showed wide, visible bands, and grays looked green. The maintainer
asked for higher color output and for the green tint to be calibrated out.
That panel is wired to 16 data lines, so it cannot show more than RGB565.

The tint comes from the truncation together with the panel's wiring. The
ES3C50P is an RGB panel driven over 16 of its 24 data lines. Its unused low
bits are taken to be tied to ground, the usual design for these boards; no
schematic was found to confirm it, but the tint the maintainer saw matches.
On such a panel, a red or blue level q shows as 8q and a green level q as 4q.
Truncation loses up to 7 levels of red and blue but only 3 of green, so every
gray leans green. Gray 12 showed as red 8, green 12, and blue 8: half again as
much green in the darkest areas.

The WT32-SC01 Plus is different: its ST7796 controller takes RGB565 over an
8-bit bus and expands it into its own 18-bit memory. Truncation is close to
neutral there, and the grounded-bit rounding would tint bright grays slightly
magenta.

## Decision

Varying 8 x 8 tiles of every ESPHome receiver frame get a screen-anchored 4 x 4
Bayer ordered dither, and flat tiles stay exact. Any width and height work; the
last partial tile is padded and cropped.

A receiver's stream configuration sets `has_grounded_low_bits: true` for a
panel wired like the ES3C50P. Its frames use `receiver_rgb565`: red and blue
round to the nearest level the panel shows, and green absorbs their mean
rounding error, so every gray has green at exactly twice the red level and
shows as neutral. White is `0xFFDF` (248, 248, 248). The dithered average
equals the source except where a channel clamps at the panel's limits: red or
blue above 248 (whose negative error also pulls green down), so grays from 249
to 255 all show as 248; green above 252; and green pushed below 0 or above 252
by the red and blue error.

Without the setting, frames use the Presto's measured quantizer
(`dithered_rgb565`), which the Presto keeps byte for byte.

Dither noise compresses worse. When a frame's base64 length would exceed the
receiver's buffer (`scaled_encoded_capacity`), it falls back. On a grounded
panel it is sent undithered with the same rounding, then plainly truncated,
whichever first fits; otherwise it goes straight to truncation. Truncation is what the receiver
always accepted, so no frame that fit before is refused now. Server-streamed
camera frames keep their own encoder.

## Why

An ordered dither mixes two neighboring levels in a fixed pattern, so a
gradient reads as a smooth ramp instead of steps. The threshold grid is
anchored to screen coordinates, so an unchanged picture encodes to the same
bytes in every frame and never shimmers. Flat tiles keep exact colors, which
keeps text and UI fills crisp and keeps zlib's long runs. Tying green to the
red and blue error fixes the tint at its source. A per-panel switch keeps the
correction off a controller that expands colors itself.

## Evidence

The maintainer, viewing the Now Playing idle screen on the 800 x 480 panel:
"'Nothing Playing' screen is very low-bit. Can we get a higher bit output?"
and then "The green has a green tint too. Is it possible to calibrate it?" A
synthetic full-screen 800 x 480 radial glow is 8,400 zlib bytes truncated and
36,808 with `receiver_rgb565` (49,080 base64 characters), well under the
receiver's 400,000-character buffer at that size. The codec tests check the
dithered gradient, the flat fill, neutral grays at all 256 levels (flat and
dithered), the dithered average, odd widths, both overflow fallbacks on a
grounded panel and the one without the setting, the
buffer sizes against `castkit_display.h`, and repeatable output.
