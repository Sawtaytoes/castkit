import { render, screen } from "@testing-library/preact"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import { CompactMusicPlayer } from "./CompactMusicPlayer.tsx"
import { MusicPlayer } from "./MusicPlayer.tsx"
import "../styles.css"
import "../platform/platform.css"
import { defined } from "@castkit/sdk/defined"

/**
 * The view as the platform shows it: inside `.platform`, whose stylesheet
 * boxes every button and input. The view's own controls must win.
 */
test("inside the platform the controls keep the view's own sizes and the current row is not dimmed", async () => {
  await page.viewport(1024, 600)
  render(
    <main class="platform">
      <div
        style={{
          position: "relative",
          width: "1024px",
          height: "600px",
        }}
      >
        <MusicPlayer
          data={buildMusicPlayer({ nowMs: Date.now() })}
          layout="side-by-side"
          isLyricsTabVisible
          playedRowCount={2}
          isControlEnabled
          onAction={async () => undefined}
        />
      </div>
    </main>,
  )
  const pause = screen.getByRole("button", {
    name: "Pause",
  })
  const next = screen.getByRole("button", {
    name: "Next track",
  })
  expect(pause.getBoundingClientRect().height).toBe(52)
  expect(next.getBoundingClientRect().height).toBe(40)
  expect(getComputedStyle(next).borderTopWidth).toBe("0px")
  const current = screen.getByRole("button", {
    current: true,
  })
  expect(current).toBeDisabled()
  expect(getComputedStyle(current).opacity).toBe("1")
  expect(current.getBoundingClientRect().height).toBe(46)
  const volume = screen.getByRole("slider", {
    name: "Volume",
  })
  expect(getComputedStyle(volume).paddingTop).toBe("0px")
  expect(getComputedStyle(volume).borderTopWidth).toBe(
    "0px",
  )
})

/** The opened compact card at a panel size, which carries the way back. */
const renderOpened = async ({
  width,
  height,
  layout,
}: {
  width: number
  height: number
  layout: "side-by-side" | "wide-waveform"
}) => {
  await page.viewport(width, height)
  const mounted = render(
    <main class="platform" style={{ padding: 0 }}>
      <div
        style={{
          display: "flex",
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        <CompactMusicPlayer
          data={buildMusicPlayer({ nowMs: Date.now() })}
          layout={layout}
          isLyricsTabVisible
          playedRowCount={2}
          isControlEnabled
          isExpanded
          onAction={async () => undefined}
        />
      </div>
    </main>,
  )
  await document.fonts.ready
  const readBox = (selector: string) =>
    defined(
      mounted.container.querySelector(selector),
    ).getBoundingClientRect()
  return {
    back: screen
      .getByRole("button", { name: "Back to overview" })
      .getBoundingClientRect(),
    readBox,
  }
}

test("beside the player, the queue uses the full height and the way back stays in the player's column", async () => {
  const { back, readBox } = await renderOpened({
    width: 1024,
    height: 600,
    layout: "side-by-side",
  })
  const side = readBox(".music-side")
  expect(side.top).toBe(0)
  expect(side.height).toBe(600)
  expect(back.height).toBeGreaterThanOrEqual(44)
  expect(back.right).toBeLessThanOrEqual(side.left)
  expect(back.bottom).toBeLessThanOrEqual(
    readBox(".music-art-frame").top,
  )
  expect(
    readBox(".music-player-picker").bottom,
  ).toBeLessThanOrEqual(600)
})

test("in the wide-waveform layout the way back sits beside the header and adds no row", async () => {
  const { back, readBox } = await renderOpened({
    width: 1024,
    height: 600,
    layout: "wide-waveform",
  })
  const header = readBox(".music-header")
  expect(header.top).toBe(0)
  expect(back.right).toBeLessThanOrEqual(header.left)
  expect(back.bottom).toBeLessThanOrEqual(header.bottom)
  expect(readBox(".music-side").width).toBe(1024)
})

test.each([
  ["side-by-side", 824],
  ["side-by-side", 480],
  ["wide-waveform", 824],
] as const)("a narrow window stacks the way back above the %s player at %i px tall", async (layout, height) => {
  const { back, readBox } = await renderOpened({
    width: 384,
    height,
    layout,
  })
  const side = readBox(".music-side")
  // The contents, not only their box: a centered column overflows upward.
  expect(back.bottom).toBeLessThanOrEqual(
    readBox(".music-title").top,
  )
  expect(
    readBox(".music-player-picker").bottom,
  ).toBeLessThanOrEqual(side.top)
  expect(side.width).toBe(384)
  expect(side.height).toBeGreaterThan(70)
})

test("a display too short for every control keeps the way back uncovered", async () => {
  const { back, readBox } = await renderOpened({
    width: 1024,
    height: 280,
    layout: "side-by-side",
  })
  expect(back.bottom).toBeLessThanOrEqual(
    readBox(".music-title").top,
  )
})

test("a wide-waveform player too narrow for the way back beside its header keeps every control whole", async () => {
  const { back, readBox } = await renderOpened({
    width: 800,
    height: 600,
    layout: "wide-waveform",
  })
  expect(back.bottom).toBeLessThanOrEqual(
    readBox(".music-header").top,
  )
  expect(
    readBox(".music-volume").right,
  ).toBeLessThanOrEqual(readBox(".music-chip").left)
  expect(readBox(".music-chip").right).toBeLessThanOrEqual(
    800,
  )
})
