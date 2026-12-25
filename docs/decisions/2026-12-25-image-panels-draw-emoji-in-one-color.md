# Image panels draw emoji in one color

- **Status:** Accepted
- **Date:** 2026-12-25
- **Type:** technical
- **Supersedes:** None
- **Superseded by:** None

## Decision

The image views draw emoji with a bundled one-color font, Noto Emoji, in the color of the
text around them. In `PANEL_FONT_FAMILY` it comes after the panel face and before DejaVu
Sans. DejaVu has a few emoji but not the sequences that start with them, so in the other
order ❤️‍🔥 drew a heart and a box. Letters, digits, `← ↑ → ↓`, kana, and kanji do not
change. Symbols that are also emoji, such as ❤, ☀, ↔, ✔, and ㊗, now use the emoji font's
shape. Satori, the Chromium engine, and the Storybook previews all load the same two files.

A keycap, such as 1️⃣, still draws its digit and a box. An emoji newer than the
bundled font, such as those from Unicode 16, draws a box.

Now Playing still strips emoji from song titles, because there they are decoration that
uses up width. An agenda keeps them, because a person typed them into the event.

[Weather marks](2026-09-11-a-weather-condition-mark-is-drawn-by-castkit-from-the-home-assistant-code.md)
stay drawn paths. This font is for text that people write, not for CastKit's own icons.

## Context

A calendar event named "🎄 Christmas dinner" showed a crossed box on a Spectra 6 panel.
Satori reads only the fonts CastKit bundles, and none had that glyph. The container's own
color emoji font does not help, because Satori cannot use system fonts.

## Why

Color art (Twemoji) was rendered beside the one-color font at the agenda's text size on
the Spectra 6, four-gray, and monochrome palettes. Light-colored emoji, such as a tooth or
a martial arts uniform, disappeared on the paper, and the rest turned to dither noise on
the gray and monochrome panels. Every one-color glyph stayed readable on all three.

## Evidence

- The owner's photo of the panel, 2026-12-25, showing the crossed box.
- [The comparison](../previews/2026-12-25-emoji-on-image-panels.png): no emoji font, color
  art, and the one-color font, on the Spectra 6, four-gray, and monochrome palettes.
- `packages/render/src/fonts.test.ts` covers joined, flag, skin tone, and
  variation-selector emoji, invisible characters, and the space after an emoji.
