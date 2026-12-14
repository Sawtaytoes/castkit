# UC8179 panels on the gray4 driver get four gray levels

- **Status:** Accepted
- **Date:** 2026-12-14
- **Type:** Device capabilities / Render pipeline
- **Supersedes:** None
- **Superseded by:** [2026-12-14-gray-panels-get-a-tonal-role-scale.md](2026-12-14-gray-panels-get-a-tonal-role-scale.md), only for the point that a view lays out for `grayscale4` exactly as it does for `monochrome`. The palette and the repaint inference stand.

## Decision

**A 7.5-inch UC8179 panel (800x480) driven by a 2-bit gray driver is a
`grayscale4` panel, and CastKit dithers its render to exactly four levels.**

- `ColorMode` gains `"grayscale4"`, with `GRAYSCALE4_PALETTE`:
  `[0,0,0]`, `[85,85,85]`, `[144,144,144]`, `[255,255,255]`, black first and
  white last. The steps are not evenly spaced; see Why. `PALETTE_BY_COLOR_MODE` is still the one place a mode becomes a
  palette.
- **`"grayscale"` keeps its meaning.** It is the M5Paper's sixteen levels, and
  saved device configs name it. The four-level panel gets a new value rather
  than a level count on the old one.
- The device config schema, the browser `color` schema, the admin color
  options ("Grayscale (4 levels)"), the view and WebSocket color unions, and
  the Storybook color-mode control accept the new value. A pre-2026-09-14
  Slatecast bundle reads it through the legacy `colour` alias as `greyscale`.
- A view lays out for `grayscale4` exactly as it does for `monochrome` and
  `grayscale`: `EPAPER_PALETTE_BY_COLOR_MODE.grayscale4` is `"mono"` and the
  readable font floor is 15 px. Only the quantize step differs.
- `getDefaultRepaint` infers `slow` for `grayscale4`, even when the panel is
  pulled over HTTP. The gray waveform is a full refresh of a few seconds with
  no partial update, so the `http-pull` inference that calls the M5Paper `fast`
  does not fit it. An explicit `repaint` still wins.

## Context

The firmware for a 7.5-inch UC8179 panel is moving to an ESPHome `epaper_spi`
driver model, `waveshare-7.5in-v2-gray4`, whose framebuffer stores 2 bits per
pixel: level 0 is black and level 3 is white. That driver comes from esphome
PR #22983. ESPHome's `online_image` decodes CastKit's PNG as 8-bit
`GRAYSCALE`, and the driver reduces each pixel to one of the four levels with
`color_to_gray4` in `components/epaper_spi/colorconv.h`:
`min(3, (rec601_luma(color) + 32) >> 6)`. The Rec.601 weights in
`display_color_utils.h` (77, 150, and 29, over 256) sum to 256, so a neutral
gray's luma is its own value. The owner
wants to give this panel tone with levels of gray instead of a 1-bit render.

Until now the panel was registered as `monochrome`, so CastKit dithered to two
inks and the panel could not show the two grays it can paint.

## Why

**The palette values land on the driver's levels, one each.** Under
`color_to_gray4`, a neutral gray falls in level 0 at 0–31, level 1 at 32–95,
level 2 at 96–159, and level 3 at 160–255. So 0, 85, 144, and 255 map to levels
0, 1, 2, and 3. No server-side gray rounds onto a neighbor's panel level, and no
panel level goes unused.

**Why the light gray is 144 and not 170.** An evenly spaced palette (0, 85,
170, 255) looks natural, but 170 falls in level 3 and paints white, so the
panel would show only three shades. The first version of this change shipped
that palette, because it assumed the driver kept the top two bits
(`value >> 6`); the driver source says otherwise. 144 sits inside level 2 under
the driver's formula and also under a uniform `round(value × 3 / 255)`, so the
palette still works if the upstream pull request changes to that formula.

**Two levels wasted half the panel's tone.** With four levels, a photo or a
gradient is carried mostly by the ink rather than by error-diffusion speckle,
and an anti-aliased letter edge can keep a gray step.

**The all-neutral trap does not apply.** The
[2026-09-17 record](2026-09-17-the-m5paper-is-sent-sixteen-gray-levels-not-one-bit.md)
found that `quantizeRgbaToPalette`'s neutral protection once collapsed an
all-neutral palette to its two ends. Protection is now gated on
`getHasChromaticInk`, and every entry of `GRAYSCALE4_PALETTE` is neutral, so the
four-level palette skips it. A test proves it: a flat 100 quantizes to 85, a
flat 160 to 144, a flat 128 dithers only between 85 and 144, and a ramp uses all
four levels.

**Why a new value instead of changing `grayscale`.** The M5Paper's saved config
uses `"grayscale"`, and its firmware expects sixteen levels. Changing that value
would silently cut the M5Paper to four levels.

## Evidence

- `packages/core/src/pipeline/quantize.test.ts`, `GRAYSCALE4_PALETTE`: a port
  of `color_to_gray4` as written maps the palette to levels 0, 1, 2, and 3 in
  order; a uniform three-step rounding does too; 170 would map to level 3; mid
  grays land on 85 or 144 and never on 0 or 255; and a quantized ramp reaches
  all four driver levels.
- Driver source: `color_to_gray4` in `components/epaper_spi/colorconv.h` of
  the `epaper_spi` component from esphome PR #22983.
- `packages/server/src/config/env.test.ts`: a `grayscale4` device parses and
  gets the four-level palette, and `grayscale` still gets sixteen levels.
- `packages/server/src/views/viewsForDevice.test.ts`: a `grayscale4` panel is
  inferred `slow` with or without `http-pull`.
