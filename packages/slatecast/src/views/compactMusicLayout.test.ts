import { expect, test } from "vitest"
import {
  countVisibleQueueColumns,
  FULL_CONTROLS_COMPACT_MUSIC_HEIGHT,
  getCompactMusicLayout,
  RICH_COMPACT_MUSIC_HEIGHT,
} from "./compactMusicLayout.ts"

test("a wide desk card uses both queue columns rather than leaving its width empty", () => {
  const fit = getCompactMusicLayout({
    width: 969,
    height: 219,
  })
  expect(fit.isWide).toBe(true)
  expect(fit.hasRichControls).toBe(false)
  expect(fit.hasVolumeControls).toBe(false)
  expect(fit.artworkSize).toBe(144)
  expect(fit.queueColumns).toBe(2)
  expect(fit.queueCount).toBe(6)
})

test("tall wide cards enlarge artwork and unlock waveform, transport, volume, and speaker controls", () => {
  const belowRich = getCompactMusicLayout({
    width: 1380,
    height: RICH_COMPACT_MUSIC_HEIGHT - 1,
  })
  expect(belowRich.hasRichControls).toBe(false)
  expect(belowRich.hasVolumeControls).toBe(false)

  const mediumTall = getCompactMusicLayout({
    width: 1380,
    height: RICH_COMPACT_MUSIC_HEIGHT,
  })
  expect(mediumTall.isWide).toBe(true)
  expect(mediumTall.hasRichControls).toBe(true)
  expect(mediumTall.hasVolumeControls).toBe(false)
  expect(mediumTall.artworkSize).toBeGreaterThan(200)
  expect(mediumTall.queueColumns).toBe(3)

  const belowFull = getCompactMusicLayout({
    width: 1380,
    height: FULL_CONTROLS_COMPACT_MUSIC_HEIGHT - 1,
  })
  expect(belowFull.hasRichControls).toBe(true)
  expect(belowFull.hasVolumeControls).toBe(false)

  const large = getCompactMusicLayout({
    width: 1860,
    height: FULL_CONTROLS_COMPACT_MUSIC_HEIGHT,
  })
  expect(large.hasRichControls).toBe(true)
  expect(large.hasVolumeControls).toBe(true)
  expect(large.primaryWidth).toBe(744)
  expect(large.artworkSize).toBeGreaterThanOrEqual(290)
  expect(large.queueColumns).toBe(4)
})

test("countVisibleQueueColumns avoids empty trailing columns when fewer upcoming tracks exist", () => {
  expect(
    countVisibleQueueColumns({
      maxColumns: 5,
      rowCount: 6,
      itemCount: 12,
    }),
  ).toBe(2)
  expect(
    countVisibleQueueColumns({
      maxColumns: 4,
      rowCount: 6,
      itemCount: 30,
    }),
  ).toBe(4)
  expect(
    countVisibleQueueColumns({
      maxColumns: 3,
      rowCount: 5,
      itemCount: 0,
    }),
  ).toBe(1)
})

test("printer competition narrows the player and leaves only complete spare rows", () => {
  const fit = getCompactMusicLayout({
    width: 308,
    height: 219,
  })
  expect(fit.isWide).toBe(false)
  expect(fit.queueColumns).toBe(1)
  expect(fit.queueCount).toBe(2)
  expect(
    getCompactMusicLayout({ width: 308, height: 177 })
      .queueCount,
  ).toBe(0)
  expect(
    getCompactMusicLayout({ width: 308, height: 178 })
      .queueCount,
  ).toBe(1)
})
