import { expect, test } from "vitest"
import {
  DEFAULT_ANNOUNCEMENT_FOCUS_SECONDS,
  getAnnouncementRemainingMilliseconds,
  MAX_ANNOUNCEMENT_FOCUS_SECONDS,
  matchesAnnouncementTargetFilter,
  readAnnouncementFocusSeconds,
  readAnnouncementTargetFilter,
} from "./announcementSpotlight.ts"

test("readAnnouncementFocusSeconds clamps bounds and uses default for missing values", () => {
  expect(readAnnouncementFocusSeconds(undefined)).toBe(
    DEFAULT_ANNOUNCEMENT_FOCUS_SECONDS,
  )
  expect(readAnnouncementFocusSeconds("8")).toBe(
    DEFAULT_ANNOUNCEMENT_FOCUS_SECONDS,
  )
  expect(readAnnouncementFocusSeconds(0)).toBe(0)
  expect(readAnnouncementFocusSeconds(-5)).toBe(0)
  expect(readAnnouncementFocusSeconds(12)).toBe(12)
  expect(readAnnouncementFocusSeconds(99)).toBe(
    MAX_ANNOUNCEMENT_FOCUS_SECONDS,
  )
})

test("target filters match case-insensitively across comma-separated labels and target arrays", () => {
  const filter = readAnnouncementTargetFilter(
    " Basement Group , media_player.desk_speakers ",
  )
  expect(filter).toEqual([
    "basement group",
    "media_player.desk_speakers",
  ])
  expect(
    matchesAnnouncementTargetFilter({
      announcement: {
        id: "1",
        message: "Dinner is ready.",
        target: "Kitchen, Basement Group",
        atMs: 1_000,
      },
      targets: filter,
    }),
  ).toBe(true)
  expect(
    matchesAnnouncementTargetFilter({
      announcement: {
        id: "2",
        message: "Laundry is ready.",
        target: "All Speakers",
        targets: ["media_player.desk_speakers"],
        atMs: 1_000,
      },
      targets: filter,
    }),
  ).toBe(true)
  expect(
    matchesAnnouncementTargetFilter({
      announcement: {
        id: "3",
        message: "Bedroom timer finished.",
        target: "Upstairs",
        targets: ["media_player.upstairs"],
        atMs: 1_000,
      },
      targets: filter,
    }),
  ).toBe(false)
  expect(
    matchesAnnouncementTargetFilter({
      announcement: {
        id: "4",
        message: "Unfiltered message.",
        atMs: 1_000,
      },
      targets: [],
    }),
  ).toBe(true)
})

test("getAnnouncementRemainingMilliseconds accounts for elapsed time, overrides, clock skew, and disabled focus", () => {
  const now = 1_700_000_010_000
  expect(
    getAnnouncementRemainingMilliseconds({
      announcement: {
        id: "1",
        message: "Fresh announcement",
        atMs: now - 2_000,
      },
      focusSeconds: 8,
      now,
    }),
  ).toBe(6_000)
  expect(
    getAnnouncementRemainingMilliseconds({
      announcement: {
        id: "2",
        message: "Stale announcement",
        atMs: now - 20_000,
      },
      focusSeconds: 8,
      now,
    }),
  ).toBe(0)
  expect(
    getAnnouncementRemainingMilliseconds({
      announcement: {
        id: "3",
        message: "Slightly ahead clock",
        atMs: now + 2_000,
      },
      focusSeconds: 6,
      now,
    }),
  ).toBe(6_000)
  expect(
    getAnnouncementRemainingMilliseconds({
      announcement: {
        id: "4",
        message: "Custom duration",
        atMs: now - 1_000,
        durationSeconds: 12,
      },
      focusSeconds: 8,
      now,
    }),
  ).toBe(11_000)
  expect(
    getAnnouncementRemainingMilliseconds({
      announcement: {
        id: "5",
        message: "Disabled panel",
        atMs: now,
        durationSeconds: 12,
      },
      focusSeconds: 0,
      now,
    }),
  ).toBe(0)
})
