import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import {
  NowPlayingDashboard,
  type NowPlayingDashboardProps,
} from "./NowPlayingDashboard.tsx"
import { NowPlayingGrayColumn } from "./NowPlayingGrayColumn.tsx"
import { getToneRoles } from "./toneRoles.ts"
import { READABLE_FONT_FLOOR_PX } from "./viewStyles.ts"

/**
 * A view is a pure function of its props, so these call it directly and read
 * the element tree it returns. They guard the two things the 2026-12-22 desk
 * rework fixed: the long date wrapped onto a second line beside the time, and
 * a panel with real grays drew every line in solid black.
 */

/** Every string in the returned tree, in document order. */
const collectText = (
  node: ReactNode,
): readonly string[] => {
  if (typeof node === "string") {
    return [node]
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectText)
  }
  if (isValidElement(node)) {
    return collectText(
      (node.props as { children?: ReactNode }).children,
    )
  }
  return []
}

/** Every inline style in the returned tree, in document order. */
const collectStyles = (
  node: ReactNode,
): readonly Record<string, unknown>[] => {
  if (Array.isArray(node)) {
    return node.flatMap(collectStyles)
  }
  if (isValidElement(node)) {
    const props = node.props as {
      style?: Record<string, unknown>
      children?: ReactNode
    }
    return (props.style ? [props.style] : []).concat(
      collectStyles(props.children),
    )
  }
  return []
}

const SAMPLE: Omit<
  NowPlayingDashboardProps,
  "width" | "height" | "colorMode"
> = {
  title: "Morning Light",
  artist: "The Quiet Harbor Ensemble/Mira Castellanos",
  album: "Songs for a Slow Sunday Original Soundtrack",
  isPlaying: true,
  time: "2:57a",
  date: "Tuesday, December 22",
  artworkDataUri: "data:image/png;base64,AAAA",
}

describe("NowPlayingDashboard on a landscape gray panel", () => {
  const element = NowPlayingDashboard({
    ...SAMPLE,
    width: 800,
    height: 480,
    colorMode: "grayscale4",
  })

  test("hands the layout to the gray art column", () => {
    expect(element.type).toBe(NowPlayingGrayColumn)
  })

  test("fills the column with the panel's own rule gray and sets the artist in the secondary gray", () => {
    const tones = getToneRoles({ colorMode: "grayscale4" })
    const column = NowPlayingGrayColumn(
      element.props as Parameters<
        typeof NowPlayingGrayColumn
      >[0],
    )
    const styles = collectStyles(column)

    expect(
      styles.some(
        (style) => style.backgroundColor === tones.rule,
      ),
    ).toBe(true)
    expect(tones.rule).toBe("#909090")
    expect(
      styles.filter(
        (style) => style.color === tones.secondaryText,
      ).length,
    ).toBeGreaterThan(0)
    expect(collectText(column)).toEqual([
      "2",
      ":",
      "57",
      "a",
      "TUE",
      "Dec 22",
      "Morning Light",
      "The Quiet Harbor Ensemble/Mira Castellanos",
      "Songs for a Slow Sunday Original Soundtrack",
    ])
  })

  test("sets the album apart with a gray rule and regular black type", () => {
    const tones = getToneRoles({ colorMode: "grayscale4" })
    const styles = collectStyles(
      NowPlayingGrayColumn(
        element.props as Parameters<
          typeof NowPlayingGrayColumn
        >[0],
      ),
    )
    const albumRule = styles.at(-2)
    const albumLine = styles.at(-1)

    expect(albumRule?.backgroundColor).toBe(tones.rule)
    expect(albumLine?.fontWeight).toBe(400)
    expect(albumLine?.color).toBe(tones.ink)
  })

  test("drops a placeholder artist", () => {
    const placeholderElement = NowPlayingDashboard({
      ...SAMPLE,
      artist: "—",
      width: 800,
      height: 480,
      colorMode: "grayscale4",
    })

    expect(
      (
        placeholderElement.props as {
          visibleArtist: string
        }
      ).visibleArtist,
    ).toBe("")
  })
})

describe("NowPlayingDashboard on a panel without a gray", () => {
  test("keeps the art-beside-track layout with a one-line pill and short-date footer", () => {
    const element = NowPlayingDashboard({
      ...SAMPLE,
      width: 800,
      height: 480,
      colorMode: "spectra6",
    })

    expect(element.type).toBe("div")
    expect(collectText(element)).toEqual([
      "Morning Light",
      "The Quiet Harbor Ensemble/Mira Castellanos",
      "Songs for a Slow Sunday Original Soundtrack",
      "TUE",
      "Dec 22",
      "2",
      ":",
      "57",
      "a",
    ])
  })

  test("keeps the plain date string on a compact panel", () => {
    const element = NowPlayingDashboard({
      ...SAMPLE,
      width: 250,
      height: 122,
      colorMode: "monochrome",
      date: "Tue 12/22",
    })

    expect(collectText(element)).toEqual([
      "Morning Light",
      "The Quiet Harbor Ensemble/Mira Castellanos",
      "Songs for a Slow Sunday Original Soundtrack",
      "Tue 12/22",
      "2:57a",
    ])
  })
})

describe("NowPlayingDashboard on a portrait gray panel", () => {
  test("keeps the art-beside-track layout, because the column needs width", () => {
    const element = NowPlayingDashboard({
      ...SAMPLE,
      width: 540,
      height: 960,
      colorMode: "grayscale",
    })

    expect(element.type).toBe("div")
  })

  test("sizes the footer from the width, so the time stays on the panel", () => {
    const width = 540
    const element = NowPlayingDashboard({
      ...SAMPLE,
      time: "12:57PM",
      width,
      height: 960,
      colorMode: "grayscale",
    })
    const styles = collectStyles(element)
    const footerStyles = styles.slice(
      styles.findLastIndex(
        (style) => style.justifyContent === "space-between",
      ),
    )
    const fontSizes = footerStyles.flatMap((style) =>
      typeof style.fontSize === "number"
        ? [style.fontSize]
        : [],
    )

    expect(fontSizes).toHaveLength(3)
    // "TUE", "Dec 22", and "12:57PM" at the 0.6 em a bold glyph can take.
    const [pillFontSize, dateFontSize, timeFontSize] =
      fontSizes as [number, number, number]
    expect(
      0.6 *
        (3 * pillFontSize +
          6 * dateFontSize +
          7 * timeFontSize),
    ).toBeLessThan(width - 2 * 58 - 40)
  })
})

describe("NowPlayingGrayColumn at other landscape sizes", () => {
  const readColumnStyles = ({
    width,
    height,
  }: {
    width: number
    height: number
  }) => {
    const element = NowPlayingDashboard({
      ...SAMPLE,
      width,
      height,
      colorMode: "grayscale4",
    })
    expect(element.type).toBe(NowPlayingGrayColumn)
    return collectStyles(
      NowPlayingGrayColumn(
        element.props as Parameters<
          typeof NowPlayingGrayColumn
        >[0],
      ),
    )
  }

  test.each([
    { width: 400, height: 240 },
    { width: 500, height: 480 },
    { width: 800, height: 480 },
    { width: 960, height: 540 },
    { width: 1360, height: 480 },
  ])("keeps every line readable and the title and artist inside the cover's height at $width x $height", ({
    width,
    height,
  }) => {
    const styles = readColumnStyles({ width, height })
    const fontSizes = styles.flatMap((style) =>
      typeof style.fontSize === "number"
        ? [style.fontSize]
        : [],
    )
    expect(Math.min(...fontSizes)).toBeGreaterThanOrEqual(
      READABLE_FONT_FLOOR_PX.grayscale4,
    )

    const [titleStyle, artistStyle] = styles.filter(
      (style) => style.WebkitLineClamp !== undefined,
    ) as {
      fontSize: number
      lineHeight: number
      marginTop?: number
    }[]
    const coverRow = styles[
      styles.indexOf(titleStyle as never) - 1
    ] as { height: number }
    const readHeight = (style?: {
      fontSize: number
      lineHeight: number
      marginTop?: number
    }) =>
      (style?.fontSize ?? 0) *
        (style?.lineHeight ?? 0) *
        2 +
      (style?.marginTop ?? 0)
    expect(
      readHeight(titleStyle) + readHeight(artistStyle),
    ).toBeLessThanOrEqual(coverRow.height)
  })

  test("a word longer than a line breaks instead of running off the panel", () => {
    expect(
      readColumnStyles({ width: 800, height: 480 })
        .filter(
          (style) => style.WebkitLineClamp !== undefined,
        )
        .map((style) => style.overflowWrap),
    ).toEqual(["break-word", "break-word", "break-word"])
  })

  test("a panel too narrow for the pill and date keeps the classic layout", () => {
    expect(
      NowPlayingDashboard({
        ...SAMPLE,
        width: 250,
        height: 210,
        colorMode: "grayscale4",
      }).type,
    ).toBe("div")
  })

  test("an empty artwork string counts as no artwork", () => {
    const element = NowPlayingDashboard({
      ...SAMPLE,
      artworkDataUri: "",
      width: 800,
      height: 480,
      colorMode: "grayscale4",
    })
    const column = NowPlayingGrayColumn(
      element.props as Parameters<
        typeof NowPlayingGrayColumn
      >[0],
    )
    expect(
      collectStyles(column).some(
        (style) => style.objectFit === "cover",
      ),
    ).toBe(false)
  })
})
