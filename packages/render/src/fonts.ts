import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Font } from "satori"

/**
 * Font assets shared by all render paths. The panel face is Atkinson
 * Hyperlegible (OFL, Braille Institute) — designed for low-vision
 * readability, which is exactly the ePaper-at-a-distance problem
 * (docs/research/epaper-fonts.md). DejaVu Sans ships alongside as the
 * fallback for symbols Atkinson lacks; Noto Sans JP supplies Japanese kana
 * and kanji; Noto Emoji supplies one-color emoji. Satori has no system-font access — it needs
 * the raw TTF bytes; Chromium gets the same faces via an embedded
 * `@font-face` (so the container needs no installed fonts).
 */

const assetsDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  "assets",
  "fonts",
)

/** The CSS `font-family` the views reference; Satori matches fonts by name. */
export const FONT_FAMILY = "Atkinson Hyperlegible"

/** Absolute paths to the TTF faces, for tools that load fonts by path (resvg). */
export const FONT_FILE_PATHS = {
  regular: join(
    assetsDirectory,
    "AtkinsonHyperlegible-Regular.ttf",
  ),
  japaneseRegular: join(
    assetsDirectory,
    "NotoSansJP-Regular.ttf",
  ),
  japaneseBold: join(
    assetsDirectory,
    "NotoSansJP-Bold.ttf",
  ),
  emojiRegular: join(
    assetsDirectory,
    "NotoEmoji-Regular.ttf",
  ),
  emojiBold: join(assetsDirectory, "NotoEmoji-Bold.ttf"),
  bold: join(
    assetsDirectory,
    "AtkinsonHyperlegible-Bold.ttf",
  ),
}

/** Read the regular + bold panel faces as raw TTF bytes. */
export const loadFontBytes = async () => {
  const [regularData, boldData] = await Promise.all([
    readFile(FONT_FILE_PATHS.regular),
    readFile(FONT_FILE_PATHS.bold),
  ])
  return { regularData, boldData }
}

/** Read the bundled Japanese fallback faces for offline image rendering. */
export const loadJapaneseFontBytes = async () => {
  const [regularData, boldData] = await Promise.all([
    readFile(FONT_FILE_PATHS.japaneseRegular),
    readFile(FONT_FILE_PATHS.japaneseBold),
  ])
  return { regularData, boldData }
}

/** Read the bundled one-color emoji faces for offline image rendering. */
export const loadEmojiFontBytes = async () => {
  const [regularData, boldData] = await Promise.all([
    readFile(FONT_FILE_PATHS.emojiRegular),
    readFile(FONT_FILE_PATHS.emojiBold),
  ])
  return { regularData, boldData }
}

/** Load panel faces and the symbol, Japanese and emoji fallbacks for Satori. */
export const loadSatoriFonts = async (): Promise<
  Font[]
> => {
  const { regularData, boldData } = await loadFontBytes()
  const [dejaVuRegular, dejaVuBold, japanese, emoji] =
    await Promise.all([
      readFile(join(assetsDirectory, "DejaVuSans.ttf")),
      readFile(
        join(assetsDirectory, "DejaVuSans-Bold.ttf"),
      ),
      loadJapaneseFontBytes(),
      loadEmojiFontBytes(),
    ])

  return [
    {
      name: FONT_FAMILY,
      data: regularData,
      weight: 400,
      style: "normal",
    },
    {
      name: FONT_FAMILY,
      data: boldData,
      weight: 700,
      style: "normal",
    },
    {
      name: "DejaVu Sans",
      data: dejaVuRegular,
      weight: 400,
      style: "normal",
    },
    {
      name: "DejaVu Sans",
      data: dejaVuBold,
      weight: 700,
      style: "normal",
    },
    {
      name: "Noto Sans JP",
      data: japanese.regularData,
      weight: 400,
      style: "normal",
    },
    {
      name: "Noto Sans JP",
      data: japanese.boldData,
      weight: 700,
      style: "normal",
    },
    {
      name: "Noto Emoji",
      data: emoji.regularData,
      weight: 400,
      style: "normal",
    },
    {
      name: "Noto Emoji",
      data: emoji.boldData,
      weight: 700,
      style: "normal",
    },
  ]
}
