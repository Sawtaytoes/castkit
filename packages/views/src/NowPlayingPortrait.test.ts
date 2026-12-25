import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import { expandComponent } from "./__tests__/setup/expandComponent.ts"
import { NowPlayingDashboard } from "./NowPlayingDashboard.tsx"
import { NowPlayingPortrait } from "./NowPlayingPortrait.tsx"
import { getToneRoles } from "./toneRoles.ts"

type DrawnBox = {
  type: unknown
  style: Record<string, unknown>
  text: string
}

const readText = (node: ReactNode): string =>
  Array.isArray(node)
    ? node.map(readText).join("")
    : isValidElement(node)
      ? readText(
          (node.props as { children?: ReactNode }).children,
        )
      : typeof node === "string"
        ? node
        : ""

/** Every styled element the view draws, in document order. */
const collectBoxes = (
  unexpandedNode: ReactNode,
): readonly DrawnBox[] => {
  const node = expandComponent(unexpandedNode)
  if (Array.isArray(node)) {
    return node.flatMap(collectBoxes)
  }
  if (!isValidElement(node)) {
    return []
  }
  const props = node.props as {
    style?: Record<string, unknown>
    children?: ReactNode
  }
  const box: DrawnBox = {
    type: node.type,
    style: props.style ?? {},
    text: readText(props.children),
  }
  return [box].concat(collectBoxes(props.children))
}

const SAMPLE = {
  title: "Morning Light",
  artist: "The Quiet Harbor Ensemble",
  album: "Songs for a Slow Sunday",
  isPlaying: true,
  time: "12:57p",
  date: "Wednesday, December 23",
  artworkDataUri: "data:image/png;base64,AAAA",
}

const PORTRAIT_PANELS = [
  { width: 400, height: 500 },
  { width: 480, height: 800 },
  { width: 540, height: 960 },
  { width: 1200, height: 1600 },
]

const COLOR_MODES = [
  "grayscale",
  "grayscale4",
  "monochrome",
  "spectra6",
] as const

describe("NowPlayingDashboard on a portrait panel", () => {
  test("a clearly tall panel stacks, and a nearly square one does not", () => {
    const getLayout = (size: {
      width: number
      height: number
    }) =>
      NowPlayingDashboard({
        ...SAMPLE,
        ...size,
        colorMode: "grayscale4",
      }).type
    expect(getLayout({ width: 480, height: 800 })).toBe(
      NowPlayingPortrait,
    )
    expect(getLayout({ width: 480, height: 560 })).toBe(
      "div",
    )
    expect(getLayout({ width: 122, height: 250 })).toBe(
      "div",
    )
  })

  test("draws the track, which the side-by-side layout pushed off the panel", () => {
    const boxes = collectBoxes(
      NowPlayingDashboard({
        ...SAMPLE,
        width: 480,
        height: 800,
        colorMode: "grayscale4",
      }),
    )
    const drawn = boxes.map(({ text }) => text)
    expect(drawn).toContain("Morning Light")
    expect(drawn).toContain("The Quiet Harbor Ensemble")
    expect(drawn).toContain("Songs for a Slow Sunday")
    expect(drawn).toContain("WED")
    expect(drawn).toContain("Dec 23")
  })

  test("fills the band with the panel's gray, or rules it off on a panel without one", () => {
    const readFills = (
      colorMode: "grayscale4" | "monochrome",
    ) =>
      collectBoxes(
        NowPlayingDashboard({
          ...SAMPLE,
          width: 480,
          height: 800,
          colorMode,
        }),
      )
        .filter(({ style }) => style.width === 480)
        .map(({ style }) => style.backgroundColor)
    expect(readFills("grayscale4")).toContain(
      getToneRoles({ colorMode: "grayscale4" }).rule,
    )
    expect(readFills("monochrome")).toEqual([
      "#FFFFFF",
      "#FFFFFF",
    ])
  })

  const LONG_TRACK = {
    title:
      "My Neighbor's Bedtime Music, Lullaby Music, and Sleep Music",
    artist: "The Quiet Harbor Ensemble/Mira Castellanos",
    album:
      "Songs for a Slow Sunday Original Soundtrack Deluxe Edition",
  }

  test.each(
    PORTRAIT_PANELS.flatMap((size) =>
      COLOR_MODES.flatMap((colorMode) =>
        [SAMPLE, { ...SAMPLE, ...LONG_TRACK }].map(
          (track) => ({
            ...size,
            colorMode,
            title: track.title,
            track,
          }),
        ),
      ),
    ),
  )('"$title" finishes on $width x $height in $colorMode', ({
    width,
    height,
    colorMode,
    track,
  }) => {
    const boxes = collectBoxes(
      NowPlayingDashboard({
        ...track,
        width,
        height,
        colorMode,
      }),
    )
    const band = boxes.find(
      ({ style }) =>
        style.width === width && style.height !== height,
    )
    const art = boxes.find(({ type }) => type === "img")
    const lines = boxes.filter(
      ({ style }) => style.WebkitLineClamp !== undefined,
    )
    const trackHeight = lines.reduce(
      (total, { style }) =>
        total +
        Number(style.fontSize) *
          Number(style.lineHeight) *
          Number(style.WebkitLineClamp) +
        Number(style.marginTop ?? 0),
      0,
    )
    expect(art).toBeDefined()
    expect(lines).toHaveLength(3)
    expect(
      Number(band?.style.height) + trackHeight,
    ).toBeLessThan(height)
  })
})
