import { expect, test } from "vitest"
import {
  DEFAULT_CAMERA_ALERT_SECONDS,
  getCameraAlertKey,
  getCameraAlertRemainingMilliseconds,
  MAX_CAMERA_ALERT_SECONDS,
} from "./cameraAlertOverlay.ts"

test("getCameraAlertKey combines explicit id with timestamp and falls back to timestamp and metadata", () => {
  expect(
    getCameraAlertKey({
      isActive: true,
      id: "ring-42",
      atMs: 1_000,
      reason: "ring",
    }),
  ).toBe("ring-42:1000")
  expect(
    getCameraAlertKey({
      isActive: true,
      id: "ring-42",
      atMs: 2_000,
      reason: "ring",
    }),
  ).toBe("ring-42:2000")
  expect(
    getCameraAlertKey({
      isActive: true,
      id: "ring-42",
      reason: "ring",
    }),
  ).toBe("ring-42")
  expect(
    getCameraAlertKey({
      isActive: true,
      atMs: 1_000,
      reason: "person",
      label: "Entrance",
    }),
  ).toBe("1000:person:Entrance")
})

test("getCameraAlertRemainingMilliseconds handles active, cleared, expired, expiresAtMs, and clamping", () => {
  const now = 1_700_000_020_000
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: undefined,
      now,
    }),
  ).toBe(0)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: false,
        atMs: now,
        durationSeconds: 30,
      },
      now,
    }),
  ).toBe(0)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: true,
        atMs: now - 5_000,
        durationSeconds: 30,
      },
      now,
    }),
  ).toBe(25_000)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: true,
        atMs: now - 45_000,
        durationSeconds: 30,
      },
      now,
    }),
  ).toBe(0)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: true,
        atMs: now + 3_000,
      },
      now,
    }),
  ).toBe(DEFAULT_CAMERA_ALERT_SECONDS * 1000)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: true,
        expiresAtMs: now + 40_000,
      },
      now,
    }),
  ).toBe(40_000)
  expect(
    getCameraAlertRemainingMilliseconds({
      alert: {
        isActive: true,
        expiresAtMs: now + 999_000,
      },
      now,
    }),
  ).toBe(MAX_CAMERA_ALERT_SECONDS * 1000)
})
