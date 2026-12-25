# Noto Emoji fallback

Noto Emoji supplies the emoji that Atkinson Hyperlegible, DejaVu Sans and Noto
Sans JP lack. It is the one-color face, not Noto Color Emoji: an ePaper panel
dithers color art to a few inks, and light-colored emoji disappear on its paper.
These glyphs take the color of the text around them.

Source: Google Fonts `ofl/notoemoji/NotoEmoji[wght].ttf` at commit
[`8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5`](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoemoji).
License: SIL Open Font License 1.1, included as `NotoEmoji-OFL.txt`.

Reproduce with FontTools (development tooling only), once per weight
(400 `Regular`, 700 `Bold`):

```sh
fonttools varLib.instancer 'NotoEmoji[wght].ttf' wght=700 --output full.ttf
pyftsubset full.ttf --unicodes='U+200D,U+20E3,U+2100-1FFFFF,U+FE0F' \
  --layout-features='*' --name-IDs='*' --notdef-outline --output-file=NotoEmoji-Bold.ttf
```

The subset drops the space, the digits and the punctuation on purpose. Satori
otherwise takes the space after an emoji from this font, and it is more than
twice as wide as Atkinson's. The joiner (U+200D) and its ligatures stay, so a
family or a flag draws as one emoji.
