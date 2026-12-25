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

/** Width in px that `text` takes on one line of 100px bold panel type. */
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
    { width: 2000, height: 200, fonts: await fontsPromise },
  )
  return Number(
    svg.match(/<rect x="([\d.]+)"[^>]*fill="#010203"/)?.[1],
  )
}

// A missing piece of a sequence draws a box beside the emoji, which makes it
// wider. Satori does not report that as a missing font, so measure it.
test.each([
  { name: "a light-colored emoji", text: "🦷" },
  { name: "a heart DejaVu also has", text: "❤️" },
  { name: "a heart on fire", text: "❤️‍🔥" },
  { name: "a face that exhales", text: "😮‍💨" },
  { name: "a family", text: "👨‍👩‍👦" },
  { name: "a flag", text: "🇺🇸" },
  { name: "a skin tone", text: "✌🏿" },
])("$name draws as one emoji, with no box beside it", async ({
  text,
}) => {
  const [oneEmojiWidth, width] = await Promise.all([
    measureTextWidth("🎄"),
    measureTextWidth(text),
  ])
  expect(oneEmojiWidth).toBeGreaterThan(100)
  expect(width).toBe(oneEmojiWidth)
})

test.each([
  400, 700,
])("an event title with an emoji needs no font beyond Noto Emoji at weight %s", async (weight) => {
  const fonts = await fontsPromise
  const missingAsset = vi.fn(async () => [])
  const element = createElement(
    "div",
    {
      style: {
        fontFamily: PANEL_FONT_FAMILY,
        fontWeight: weight,
      },
    },
    "🎄 Christmas dinner",
  )
  await satori(element, {
    width: 400,
    height: 40,
    fonts,
    loadAdditionalAsset: missingAsset,
  })
  expect(missingAsset).not.toHaveBeenCalled()

  await satori(element, {
    width: 400,
    height: 40,
    fonts: fonts.filter(
      (font) => font.name !== "Noto Emoji",
    ),
    loadAdditionalAsset: missingAsset,
  })
  expect(missingAsset).toHaveBeenCalledWith("emoji", "🎄")
})

test.each([
  { name: "variation selector", text: "Party \u{FE0F}" },
  { name: "joiner", text: "Party \u{200D}" },
  { name: "tag character", text: "Party \u{E007F}" },
])("a stray invisible $name does not fail the frame", async ({
  text,
}) => {
  await expect(
    measureTextWidth(text),
  ).resolves.toBeGreaterThan(200)
})

test("the space after an emoji is as wide as the panel face's own", async () => {
  const [emoji, letter, emojiSpaceLetter] =
    await Promise.all(
      ["🎄", "C", "🎄 C"].map(measureTextWidth),
    )
  // Atkinson Bold's space is 0.32 em; each measured width rounds up to a pixel.
  const gap =
    (emojiSpaceLetter ?? 0) - (emoji ?? 0) - (letter ?? 0)
  expect(gap).toBeGreaterThanOrEqual(30)
  expect(gap).toBeLessThanOrEqual(34)
})
