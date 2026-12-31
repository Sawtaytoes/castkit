import type {
  ChannelSnapshot,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import { defined } from "@castkit/sdk/defined"
import { afterEach, expect, test, vi } from "vitest"
import { createScanActivity } from "./scanActivity.ts"

const view: ViewDefinition = {
  id: "monitor",
  name: "Monitor",
  layout: "single",
  theme: "auto",
  access: "public",
  isControlEnabled: false,
  panels: [
    {
      id: "points",
      specId: "kids-points",
      bindings: { data: "points" },
      settings: { scanSeconds: 30 },
    },
  ],
}
const scan = (atMs = Date.now()): ChannelSnapshot => ({
  id: "points",
  type: "kids-points.v1",
  status: "ready",
  data: {
    kids: [{ id: "robin", name: "Robin", pointsToday: 20 }],
    lastScan: {
      kidId: "robin",
      atMs,
      result: "awarded",
      points: 20,
    },
  },
})
afterEach(() => vi.useRealTimers())

test("a quiet broker still expires each configured scan window; duplicates do not extend it", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [
      view,
      {
        ...view,
        id: "brief",
        panels: [
          {
            ...defined(view.panels[0]),
            settings: { scanSeconds: 15 },
          },
        ],
      },
    ],
    onExpire,
  })
  const snapshot = scan()
  activity.observe(snapshot)
  vi.advanceTimersByTime(10_000)
  activity.observe(snapshot)
  vi.advanceTimersByTime(5_000)
  expect(onExpire).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(15_000)
  expect(onExpire).toHaveBeenCalledTimes(2)
  activity.dispose()
})

test("a newer scan replaces old expiry timers; refresh and disposal cancel pending updates", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [view],
    onExpire,
  })
  activity.observe(scan())
  vi.advanceTimersByTime(10_000)
  activity.observe(scan())
  vi.advanceTimersByTime(20_000)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(10_000)
  expect(onExpire).toHaveBeenCalledOnce()
  activity.observe(scan())
  activity.refresh([])
  vi.advanceTimersByTime(30_000)
  expect(onExpire).toHaveBeenCalledOnce()
  activity.observe(scan())
  activity.dispose()
  vi.advanceTimersByTime(30_000)
  expect(onExpire).toHaveBeenCalledOnce()
})

test("a countdown expires at its target even without another MQTT message", () => {
  vi.useFakeTimers({ now: 1_000_000 })
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [view],
    onExpire,
  })
  activity.observe({
    ...scan(),
    data: {
      kids: [
        {
          id: "robin",
          name: "Robin",
          pointsToday: 20,
          activeTask: {
            name: "Sitting Still",
            startedAtMs: Date.now(),
            goalMinutes: 6,
            isCountdown: true,
          },
        },
      ],
      lastScan: {
        kidId: "robin",
        atMs: Date.now(),
        result: "started",
        taskName: "Sitting Still",
        points: 0,
      },
    },
  })
  vi.advanceTimersByTime(30_000)
  expect(onExpire).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(329_999)
  expect(onExpire).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(1)
  expect(onExpire).toHaveBeenCalledTimes(2)
  activity.dispose()
})

test("room timer deadlines refresh targets even when the producer disconnects", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [],
    onExpire,
  })
  const snapshot: ChannelSnapshot = {
    id: "timers",
    type: "entities.v1",
    status: "ready",
    data: {
      entities: [10, 20].map((seconds) => ({
        id: String(seconds),
        name: "Tea",
        domain: "timer",
        state: "active",
        attributes: {
          finishes_at: new Date(
            Date.now() + seconds * 1000,
          ).toISOString(),
        },
        actions: [],
      })),
    },
  }
  activity.observe(snapshot)
  activity.observe(snapshot)
  vi.advanceTimersByTime(10_000)
  expect(onExpire).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(10_000)
  expect(onExpire).toHaveBeenCalledTimes(2)
  activity.dispose()
})

test("a cancelled timer's undo window refreshes targets when it closes", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [],
    onExpire,
  })
  activity.observe({
    id: "timers",
    type: "entities.v1",
    status: "ready",
    data: {
      entities: [
        {
          id: "timer.one.r2",
          name: "Tea",
          domain: "timer",
          state: "canceling",
          attributes: {
            finishes_at: new Date(
              Date.now() + 600_000,
            ).toISOString(),
            cancels_at: new Date(
              Date.now() + 30_000,
            ).toISOString(),
          },
          actions: ["undo_cancel"],
        },
      ],
    },
  })
  vi.advanceTimersByTime(29_999)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(onExpire).toHaveBeenCalledTimes(1)
  activity.dispose()
})

test("a quiet servers.v1 channel triggers onExpire at Watch and Attention staleness thresholds", () => {
  vi.useFakeTimers()
  const startMs = Date.parse("2026-12-16T14:00:00Z")
  vi.setSystemTime(startMs)
  const onExpire = vi.fn()
  const serversView: ViewDefinition = {
    ...view,
    id: "activity",
    panels: [
      {
        id: "servers-alerts",
        specId: "servers",
        bindings: { data: "servers/live" },
        settings: {
          presentation: "alerts",
          staleWatchMinutes: 15,
          staleAttentionMinutes: 30,
        },
      },
    ],
  }
  const activity = createScanActivity({
    getViews: () => [serversView],
    onExpire,
  })
  const makeSnapshot = (
    updatedAtMs: number,
  ): ChannelSnapshot => ({
    id: "servers/live",
    type: "servers.v1",
    status: "ready",
    data: {
      hosts: [
        {
          id: "nas-primary",
          name: "Primary NAS",
          group: "Servers",
          updatedAt: new Date(updatedAtMs).toISOString(),
        },
        {
          id: "workstation-off",
          name: "Workstation",
          group: "PCs",
          isOffline: true,
          updatedAt: new Date(
            updatedAtMs - 10 * 60_000,
          ).toISOString(),
        },
      ],
    },
  })

  activity.observe(makeSnapshot(startMs))
  vi.advanceTimersByTime(15 * 60_000 - 1)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(onExpire).toHaveBeenCalledTimes(1)

  vi.advanceTimersByTime(15 * 60_000 - 1)
  expect(onExpire).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  expect(onExpire).toHaveBeenCalledTimes(2)

  // A fresh publish replaces old timers and resets staleness deadlines.
  const refreshedMs = Date.now()
  activity.observe(makeSnapshot(refreshedMs))
  vi.advanceTimersByTime(10 * 60_000)
  activity.observe(makeSnapshot(Date.now()))
  vi.advanceTimersByTime(10 * 60_000)
  expect(onExpire).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(5 * 60_000)
  expect(onExpire).toHaveBeenCalledTimes(3)

  activity.dispose()
  vi.advanceTimersByTime(30 * 60_000)
  expect(onExpire).toHaveBeenCalledTimes(3)
})

test("servers.v1 ignores overflowing thresholds and re-arms deadlines beyond MAX_TIMEOUT_MS", () => {
  vi.useFakeTimers()
  const startMs = Date.parse("2026-12-16T14:00:00Z")
  vi.setSystemTime(startMs)
  const onExpire = vi.fn()
  const longView: ViewDefinition = {
    ...view,
    id: "servers-long",
    panels: [
      {
        id: "servers",
        specId: "servers",
        bindings: { data: "servers/live" },
        settings: {
          staleWatchMinutes: 1e305,
          staleAttentionMinutes: 40_000,
        },
      },
    ],
  }
  const activity = createScanActivity({
    getViews: () => [longView],
    onExpire,
  })
  activity.observe({
    id: "servers/live",
    type: "servers.v1",
    status: "ready",
    data: {
      hosts: [
        {
          id: "nas-primary",
          name: "Primary NAS",
          group: "Servers",
          updatedAt: new Date(startMs).toISOString(),
        },
      ],
    },
  })
  // 40,000 minutes = 2,400,000,000 ms > 2,147,483,647 ms (MAX_TIMEOUT_MS).
  vi.advanceTimersByTime(2_147_483_647)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(252_516_352)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(onExpire).toHaveBeenCalledTimes(1)
  activity.dispose()
})

test("a scoreboard is checked again at its end time, and a later end time replaces the earlier one", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const onExpire = vi.fn()
  const activity = createScanActivity({
    getViews: () => [],
    onExpire,
  })
  const game = (expiresAtMs: number): ChannelSnapshot => ({
    id: "game",
    type: "scoreboard.v1",
    status: "ready",
    data: {
      isActive: true,
      expiresAtMs,
      title: "Lantern Derby",
      players: [],
    },
  })
  activity.observe(game(1_010_000))
  vi.advanceTimersByTime(5000)
  activity.observe(game(1_020_000))
  vi.advanceTimersByTime(14_000)
  expect(onExpire).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1100)
  expect(onExpire).toHaveBeenCalledTimes(1)
  activity.observe(game(1_030_000))
  activity.observe({
    ...game(0),
    data: { isActive: false },
  })
  vi.advanceTimersByTime(60_000)
  expect(onExpire).toHaveBeenCalledTimes(1)
  activity.dispose()
})
