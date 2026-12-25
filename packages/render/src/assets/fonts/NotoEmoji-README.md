# Noto Emoji fallback

Noto Emoji supplies the emoji that Atkinson Hyperlegible, DejaVu Sans and Noto
Sans JP lack. It is the one-color face, not Noto Color Emoji: an ePaper panel
dithers color art to a few inks, and light-colored emoji disappear on its paper.
These glyphs take the color of the text around them.

Source: Google Fonts `ofl/notoemoji/NotoEmoji[wght].ttf` at commit
[`8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5`](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoemoji).
License: SIL Open Font License 1.1, included as `NotoEmoji-OFL.txt`.

Reproduce with FontTools 4.69.1 (development tooling only), once per weight
(400 `Regular`, 700 `Bold`):

```sh
fonttools varLib.instancer 'NotoEmoji[wght].ttf' wght=700 --output full.ttf
pyftsubset full.ttf --unicodes='U+0020,U+200D,U+20E3,U+2100-1FFFFF,U+FE0F' \
  --layout-features='*' --name-IDs='*' --notdef-outline --output-file=subset.ttf
python - <<'PY'
from fontTools.ttLib import TTFont
font, panel = TTFont("subset.ttf"), TTFont("AtkinsonHyperlegible-Bold.ttf")
width = panel["hmtx"][panel.getBestCmap()[0x20]][0] / panel["head"].unitsPerEm
space = font.getBestCmap()[0x20]
font["hmtx"][space] = (round(width * font["head"].unitsPerEm), 0)
font.save("NotoEmoji-Bold.ttf")
PY
```

Two details are deliberate:

- **The space has Atkinson's width.** Satori takes the space after an emoji from this
  font, and Noto Emoji's own space is more than twice as wide. Do not drop the glyph
  instead: HarfBuzz replaces an invisible character (a lone variation selector, joiner or
  tag) with the space, and without one Satori throws and the whole frame fails.
- **`PANEL_FONT_FAMILY` puts this font before DejaVu Sans.** DejaVu has a few emoji, such
  as ❤ and 😮, but not the sequences that start with them, so ❤️‍🔥 drew a heart and a box.

Known limits: a keycap (1️⃣) draws the digit and a box, because Atkinson supplies the digit.
An emoji newer than this font, such as those from Unicode 16, draws a box.
