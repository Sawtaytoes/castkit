import { describe, expect, test } from "vitest"
import {
  estimateBoldTextWidthEm,
  estimateLineCount,
  fitWrappedText,
  getIsPortraitPanel,
} from "./viewStyles.ts"

describe("getIsPortraitPanel", () => {
  test.each([
    { width: 480, height: 800, isPortrait: true },
    { width: 400, height: 500, isPortrait: true },
    { width: 399, height: 800, isPortrait: false },
    { width: 480, height: 599, isPortrait: false },
    { width: 800, height: 480, isPortrait: false },
  ])("$width x $height is $isPortrait", ({
    width,
    height,
    isPortrait,
  }) => {
    expect(getIsPortraitPanel({ width, height })).toBe(
      isPortrait,
    )
  })
})

describe("estimateBoldTextWidthEm", () => {
  test.each([
    // The widths these strings draw at, summed from the bold font file.
    { text: "MOM", drawnWidth: 2.44 },
    { text: "2024", drawnWidth: 2.46 },
    { text: "ill", drawnWidth: 0.94 },
    { text: "100%", drawnWidth: 2.73 },
    { text: "🎂🎉", drawnWidth: 2.54 },
    { text: "❤️", drawnWidth: 1.27 },
  ])("$text is never narrower than it draws", ({
    text,
    drawnWidth,
  }) => {
    const estimate = estimateBoldTextWidthEm(text)
    expect(estimate).toBeGreaterThanOrEqual(drawnWidth)
    expect(estimate).toBeLessThan(drawnWidth * 1.1)
  })
})

describe("estimateLineCount", () => {
  const countLines = (text: string) =>
    estimateLineCount({
      text,
      fontSize: 10,
      availableWidth: 58,
      maximumLineCount: 9,
    })

  test("wraps between words", () => {
    expect(countLines("")).toBe(1)
    expect(countLines("ten glyphs")).toBe(1)
    expect(countLines("ten glyphs more")).toBe(2)
  })

  test("breaks a word wider than a line", () => {
    expect(countLines("a".repeat(10))).toBe(1)
    expect(countLines("a".repeat(25))).toBe(3)
  })

  test("wide capitals wrap where the same count of narrow letters does not", () => {
    expect(countLines("ill little")).toBe(1)
    expect(countLines("MOM WISDOM")).toBe(2)
  })

  test("a Japanese closing mark stays with the glyph before it, and spaces count", () => {
    expect(countLines("日本語の音。楽家は夜")).toBe(3)
    expect(countLines("日 本 語 の 音")).toBe(2)
    expect(countLines("日本（WOW）語の音")).toBe(3)
  })

  test("a box with no width still gives a whole number", () => {
    expect(
      estimateLineCount({
        text: "two words",
        fontSize: 10,
        availableWidth: 0,
        maximumLineCount: 3,
      }),
    ).toBe(3)
  })

  test("counts a Japanese glyph as a full em that can start a line", () => {
    expect(countLines("日本語の音")).toBe(1)
    expect(countLines("日本語の音楽")).toBe(2)
  })
})

describe("fitWrappedText", () => {
  test("keeps the base size when the text fits, and shrinks it when it does not", () => {
    const fit = (text: string) =>
      fitWrappedText({
        baseFontSize: 50,
        minimumFontSize: 15,
        availableWidth: 400,
        text,
        maximumLineCount: 2,
      })
    expect(fit("Short")).toEqual({
      fontSize: 50,
      lineCount: 1,
    })
    const long = fit("several words ".repeat(5).trim())
    expect(long.lineCount).toBe(2)
    expect(long.fontSize).toBeLessThan(50)
    expect(long.fontSize).toBeGreaterThan(15)
    expect(fit("words ".repeat(200)).fontSize).toBe(15)
  })

  test("shrinks before it breaks a word in two", () => {
    const fitted = fitWrappedText({
      baseFontSize: 50,
      minimumFontSize: 15,
      availableWidth: 300,
      text: "Instrumentality",
      maximumLineCount: 3,
    })
    expect(fitted.lineCount).toBe(1)
    expect(fitted.fontSize).toBeLessThan(50)
  })
})
