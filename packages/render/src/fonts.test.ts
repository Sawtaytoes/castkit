import { PANEL_FONT_FAMILY } from "@castkit/views/viewStyles"
import { createElement } from "react"
import satori from "satori"
import { expect, test, vi } from "vitest"
import { loadSatoriFonts } from "./fonts.ts"

const fontsPromise = loadSatoriFonts()
const japaneseText =
  "日本語 ひらがな カタカナ 音楽 東京 ー「」"

test.each([
  400, 700,
])("Japanese glyphs render offline at weight %s without missing-font requests", async (weight) => {
  const fonts = await fontsPromise
  const missingAsset = vi.fn(async () => [])
  const element = createElement(
    "div",
    {
      style: {
        fontFamily: PANEL_FONT_FAMILY,
        fontWeight: weight,
        fontSize: 20,
      },
    },
    japaneseText,
  )
  await satori(element, {
    width: 800,
    height: 60,
    fonts,
    loadAdditionalAsset: missingAsset,
  })
  expect(missingAsset).not.toHaveBeenCalled()

  // Prove the check catches the original regression, rather than accepting tofu.
  await satori(element, {
    width: 800,
    height: 60,
    fonts: fonts.filter(
      (font) => font.name !== "Noto Sans JP",
    ),
    loadAdditionalAsset: missingAsset,
  })
  expect(missingAsset).toHaveBeenCalled()
})

test("adding Japanese fallback preserves existing Latin glyph outlines and layout", async () => {
  const fonts = await fontsPromise
  const element = createElement(
    "div",
    {
      style: {
        fontFamily: PANEL_FONT_FAMILY,
        fontSize: 20,
        fontWeight: 700,
      },
    },
    "Now Playing 12:34",
  )
  const withFallback = await satori(element, {
    width: 300,
    height: 50,
    fonts,
  })
  const withoutFallback = await satori(element, {
    width: 300,
    height: 50,
    fonts: fonts.filter(
      (font) => font.name !== "Noto Sans JP",
    ),
  })
  // Exact vector equality verifies the existing panel face still wins.
  expect(withFallback).toBe(withoutFallback)
})

const emojiSamples = [
  { name: "a plain emoji", text: "🎄" },
  { name: "a light-colored emoji", text: "🦷" },
  { name: "a variation selector", text: "❤️ 🏖️" },
  { name: "a joined family", text: "👨‍👩‍👦" },
  { name: "a flag", text: "🇺🇸" },
  { name: "a skin tone", text: "👋🏽" },
]

test.each(
  emojiSamples.flatMap((sample) =>
    [400, 700].map((weight) => ({ ...sample, weight })),
  ),
)("$name renders offline at weight $weight without missing-font requests", async ({
  text,
  weight,
}) => {
  const fonts = await fontsPromise
  const missingAsset = vi.fn(async () => [])
  await satori(
    createElement(
      "div",
      {
        style: {
          fontFamily: PANEL_FONT_FAMILY,
          fontWeight: weight,
          fontSize: 26,
        },
      },
      `${text} Christmas dinner`,
    ),
    {
      width: 400,
      height: 40,
      fonts,
      loadAdditionalAsset: missingAsset,
    },
  )
  expect(missingAsset).not.toHaveBeenCalled()
})

test("an event title with an emoji asks for a missing font when Noto Emoji is absent", async () => {
  const fonts = await fontsPromise
  const missingAsset = vi.fn(async () => [])
  await satori(
    createElement(
      "div",
      { style: { fontFamily: PANEL_FONT_FAMILY } },
      "🎄 Christmas dinner",
    ),
    {
      width: 400,
      height: 40,
      fonts: fonts.filter(
        (font) => font.name !== "Noto Emoji",
      ),
      loadAdditionalAsset: missingAsset,
    },
  )
  expect(missingAsset).toHaveBeenCalledWith("emoji", "🎄")
})

test("the emoji faces carry no space, so the gap after an emoji stays the panel face's", async () => {
  const fonts = await fontsPromise
  /** Left edge of the black square that follows `text` on one line. */
  const measureTextWidth = async (text: string) => {
    const svg = await satori(
      createElement(
        "div",
        {
          style: {
            display: "flex",
            fontFamily: PANEL_FONT_FAMILY,
            fontWeight: 700,
            fontSize: 100,
            whiteSpace: "pre",
          },
        },
        createElement("div", null, text),
        createElement("div", {
          style: {
            width: 7,
            height: 7,
            backgroundColor: "#010203",
          },
        }),
      ),
      { width: 2000, height: 200, fonts },
    )
    return Number(
      svg.match(
        /<rect x="([\d.]+)"[^>]*fill="#010203"/,
      )?.[1],
    )
  }
  const [emoji, letter, emojiSpaceLetter] =
    await Promise.all(
      ["🎄", "C", "🎄 C"].map(measureTextWidth),
    )
  // Atkinson Bold's space is 0.32 em; Noto Emoji's own is far wider.
  const gap =
    (emojiSpaceLetter ?? 0) - (emoji ?? 0) - (letter ?? 0)
  expect(gap).toBeGreaterThan(20)
  expect(gap).toBeLessThan(40)
})
