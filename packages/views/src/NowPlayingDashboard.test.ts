import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import {
  NowPlayingDashboard,
  type NowPlayingDashboardProps,
} from "./NowPlayingDashboard.tsx"
import { NowPlayingGrayColumn } from "./NowPlayingGrayColumn.tsx"
import { getToneRoles } from "./toneRoles.ts"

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
})
