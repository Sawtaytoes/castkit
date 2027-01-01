import type {
  ChannelSnapshot,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import { defined } from "@castkit/sdk/defined"
import { expect, test, vi } from "vitest"
import {
  getPanelActivity,
  isChannelActive,
  isViewActive,
} from "./viewActivity.ts"

const channel = (
  type: string,
  data: unknown,
): ChannelSnapshot => ({
  id: type,
  type,
  data,
  status: "ready",
})
const view = (
  panels: { id: string; channelId?: string }[],
): ViewDefinition => ({
  id: "now",
  name: "Now",
  layout: "grid",
  theme: "dark",
  access: "pin",
  isControlEnabled: true,
  isActiveOnly: true,
  panels: panels.map((panel) => ({
    id: panel.id,
    specId: panel.id,
    bindings: (panel.channelId
      ? { data: panel.channelId }
      : {}) as Record<string, string>,
    settings: {},
  })),
})

test("a printer channel is active while it lists a printer", () => {
  expect(
    isChannelActive(
      channel("printers.v1", { printers: [] }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("printers.v1", { printers: [{ id: "1" }] }),
    ),
  ).toBe(true)
})

test("a cutter channel is active only while a cutter has a current job", () => {
  const idleCutter = {
    id: "cutter-1",
    name: "Example Cutter",
    isOnline: true,
    isCutterConnected: true,
    recentJobs: [],
  }
  expect(
    isChannelActive(
      channel("cutters.v1", { cutters: [idleCutter] }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("cutters.v1", {
        cutters: [
          {
            ...idleCutter,
            currentJob: {
              id: "job-1",
              name: "Sample decal",
              status: "cutting",
              isTrace: false,
              createdAtMs: 0,
            },
          },
        ],
      }),
    ),
  ).toBe(true)
})

test("a rip deck is active only when the tower is present with a job", () => {
  const idle = {
    bays: [{ id: "1" }],
    alerts: [],
    isPresent: true,
    activeCount: 0,
    loadedDiscCount: 1,
  }
  expect(
    isChannelActive(channel("rip-deck.v1", idle)),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("rip-deck.v1", { ...idle, activeCount: 1 }),
    ),
  ).toBe(true)
  expect(
    isChannelActive(
      channel("rip-deck.v1", {
        ...idle,
        bays: [{ id: "1", jobId: "job" }],
      }),
    ),
  ).toBe(true)
  expect(
    isChannelActive(
      channel("rip-deck.v1", {
        ...idle,
        isPresent: false,
        activeCount: 1,
      }),
    ),
  ).toBe(false)
})

test("a paused track stays active only while the pause is recent, and only with a track", () => {
  const paused = channel("now-playing.v1", {
    title: "Track One",
    artist: "Artist One",
    isPlaying: false,
  })
  expect(isChannelActive(paused, () => true)).toBe(true)
  expect(isChannelActive(paused, () => false)).toBe(false)
  expect(
    isChannelActive(
      channel("now-playing.v1", {
        title: "",
        artist: "",
        isPlaying: false,
      }),
      () => true,
    ),
  ).toBe(false)
  expect(
    getPanelActivity({
      view: view([
        { id: "music", channelId: "now-playing.v1" },
      ]),
      channels: { "now-playing.v1": paused },
      isRecentlyPaused: (channelId) =>
        channelId === "now-playing.v1",
    }),
  ).toEqual({ music: true })
})

test("music is active while playing; a contract with no idle state has no answer", () => {
  expect(
    isChannelActive(
      channel("now-playing.v1", { isPlaying: false }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("now-playing.v1", { isPlaying: true }),
    ),
  ).toBe(true)
  expect(
    isChannelActive(channel("images.v1", { images: [] })),
  ).toBeUndefined()
  expect(isChannelActive(undefined)).toBe(false)
  expect(
    isChannelActive({
      id: "waiting",
      type: "printers.v1",
      data: null,
      status: "waiting",
    }),
  ).toBe(false)
})

test("a view's activity is keyed by panel, and the view is active when any panel is", () => {
  const channels = {
    rips: channel("rip-deck.v1", {
      bays: [],
      alerts: [],
      isPresent: false,
      activeCount: 0,
      loadedDiscCount: 0,
    }),
    prints: channel("printers.v1", {
      printers: [{ id: "1" }],
    }),
  }
  const composed = view([
    { id: "rip-deck", channelId: "rips" },
    { id: "printer-status", channelId: "prints" },
    { id: "clock" },
  ])
  expect(
    getPanelActivity({ view: composed, channels }),
  ).toEqual({
    "rip-deck": false,
    "printer-status": true,
  })
  expect(isViewActive({ view: composed, channels })).toBe(
    true,
  )
  expect(
    isViewActive({
      view: view([{ id: "rip-deck", channelId: "rips" }]),
      channels,
    }),
  ).toBe(false)
})

test("a view with no panel that can be idle has no activity answer, so its tab draws no dot", () => {
  const channels = {
    photos: channel("images.v1", { images: [] }),
  }
  expect(
    isViewActive({
      view: view([
        { id: "photo-frame", channelId: "photos" },
        { id: "clock" },
      ]),
      channels,
    }),
  ).toBeUndefined()
  expect(
    getPanelActivity({
      view: view([
        { id: "photo-frame", channelId: "photos" },
      ]),
      channels,
    }),
  ).toEqual({})
})

test("activity is based on selected printers and positive selected usage", () => {
  const selectedView: ViewDefinition = {
    ...view([]),
    panels: [
      {
        id: "printers",
        specId: "printer-status",
        bindings: { data: "prints" },
        settings: {
          isPrinterSelectionEnabled: true,
          printerIds: ["excluded"],
        },
      },
      {
        id: "ai",
        specId: "ai-usage",
        bindings: { data: "usage" },
        settings: {
          isProviderSelectionEnabled: true,
          providerIds: ["zero"],
          isPositiveUsageOnly: true,
        },
      },
    ],
  }
  const channels = {
    prints: channel("printers.v1", {
      printers: [{ id: "active" }],
    }),
    usage: channel("ai-usage.v1", {
      providers: [
        {
          id: "busy",
          isOk: true,
          windows: [{ percentUsed: 90 }],
        },
        {
          id: "zero",
          isOk: true,
          windows: [{ percentUsed: 0 }],
        },
      ],
    }),
  }
  expect(
    getPanelActivity({ view: selectedView, channels }),
  ).toEqual({ printers: false, ai: false })
  expect(
    isViewActive({ view: selectedView, channels }),
  ).toBe(false)
})

test("points are active only during the selected panel's scan window", () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  try {
    const kids = [
      { id: "robin", name: "Robin", pointsToday: 120 },
    ]
    const lastScan = {
      kidId: "robin",
      atMs: Date.now(),
      result: "awarded",
      points: 20,
    }
    const selected = view([
      { id: "points", channelId: "points" },
    ])
    selected.panels = selected.panels.map((panel) => ({
      ...panel,
      settings: { scanSeconds: 30 },
    }))
    const channels = {
      points: channel("kids-points.v1", { kids, lastScan }),
    }
    expect(
      isChannelActive(channel("kids-points.v1", { kids })),
    ).toBe(false)
    expect(
      getPanelActivity({ view: selected, channels }),
    ).toEqual({ points: true })
    vi.advanceTimersByTime(15_000)
    expect(isChannelActive(channels.points)).toBe(false)
    const brief = {
      ...selected,
      panels: selected.panels.map((panel) => ({
        ...panel,
        settings: {},
      })),
    }
    expect(
      getPanelActivity({
        view: brief,
        channels,
        repaint: "slow",
      }),
    ).toEqual({ points: true })
    expect(
      getPanelActivity({
        view: brief,
        channels,
        repaint: "super-slow",
      }),
    ).toEqual({ points: false })
    expect(isViewActive({ view: selected, channels })).toBe(
      true,
    )
    vi.advanceTimersByTime(15_000)
    expect(
      getPanelActivity({ view: selected, channels }),
    ).toEqual({ points: false })
    expect(isViewActive({ view: selected, channels })).toBe(
      false,
    )
    expect(
      isChannelActive(
        channel("kids-points.v1", { kids: [], lastScan }),
      ),
    ).toBe(false)
    expect(
      isChannelActive(
        channel("kids-points.v1", {
          kids,
          lastScan: {
            ...lastScan,
            atMs: Date.now() + 5001,
          },
        }),
      ),
    ).toBe(false)
    expect(
      isChannelActive(
        channel("kids-points.v1", {
          kids,
          lastScan: {
            ...lastScan,
            atMs: Date.now() + 5000,
          },
        }),
      ),
    ).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

test("an accepted countdown remains active between announcements and ends at its target", () => {
  vi.useFakeTimers({ now: 1_000_000 })
  try {
    const startedAtMs = Date.now()
    const kids = [
      {
        id: "robin",
        name: "Robin",
        pointsToday: 0,
        activeTask: {
          name: "Sitting Still",
          startedAtMs,
          goalMinutes: 6,
          isCountdown: true,
        },
      },
    ]
    const snapshot = channel("kids-points.v1", {
      kids,
      lastScan: {
        kidId: "robin",
        result: "started",
        taskName: "Sitting Still",
        points: 0,
        atMs: startedAtMs,
      },
    })
    vi.advanceTimersByTime(31_000)
    expect(isChannelActive(snapshot)).toBe(true)
    expect(
      isChannelActive(channel("kids-points.v1", { kids })),
    ).toBe(false)
    vi.advanceTimersByTime(329_000)
    expect(isChannelActive(snapshot)).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})

test("a saved local count-up keeps an active-only view open until it stops", () => {
  const running = channel("kids-points.v1", {
    kids: [
      {
        id: "robin",
        name: "Robin",
        pointsToday: 100,
        activeTask: {
          name: "Instrument Practice",
          startedAtMs: Date.now() - 3_600_000,
          goalMinutes: 30,
          bankedMinutes: 27,
          isCountdown: false,
          reader: "Practice Reader",
        },
      },
    ],
  })
  expect(isChannelActive(running)).toBe(true)
  expect(
    isChannelActive({
      ...running,
      data: {
        kids: [
          { id: "robin", name: "Robin", pointsToday: 100 },
        ],
      },
    }),
  ).toBe(false)
})

test("the room clock has no idle state when optional music is its only binding", () => {
  const room = view([{ id: "idle-dashboard" }])
  defined(room.panels[0]).bindings = { music: "music" }
  expect(
    getPanelActivity({
      view: room,
      channels: {
        music: channel("music-player.v1", {
          player: { state: "idle" },
        }),
      },
    }),
  ).toEqual({})
  expect(
    isViewActive({
      view: room,
      channels: {
        music: channel("music-player.v1", {
          player: { state: "idle" },
        }),
      },
    }),
  ).toBeUndefined()
})

test("music announcements do not mark music or announcements channels active in active-only views", () => {
  expect(
    isChannelActive(
      channel("music-player.v1", {
        player: { state: "playing", isAnnouncing: true },
      }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("announcements.v1", {
        current: {
          id: "ann-1",
          message: "Laundry is done.",
          atMs: Date.now(),
        },
      }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("camera-alert.v1", {
        isActive: true,
        id: "cam-1",
        atMs: Date.now(),
        durationSeconds: 30,
      }),
    ),
  ).toBe(false)
  const overlayView = view([{ id: "camera-alert" }])
  defined(overlayView.panels[0]).bindings = {
    data: "entrance-camera",
    alert: "entrance-alert",
  }
  expect(
    getPanelActivity({
      view: overlayView,
      channels: {
        "entrance-camera": channel("cameras.v1", {
          cameras: [
            {
              id: "camera.entrance",
              name: "Entrance",
              url: "/media/entrance",
            },
          ],
        }),
        "entrance-alert": channel("camera-alert.v1", {
          isActive: true,
          id: "cam-1",
          atMs: Date.now(),
          durationSeconds: 30,
        }),
      },
    }),
  ).toEqual({ "camera-alert": false })
})

test("a servers channel is active only when a host has an attention issue", () => {
  const healthyHost = {
    id: "nas-primary",
    name: "Primary NAS",
    group: "Servers",
    cores: 16,
    hasSmt: true,
    cpu: { load15: 6.4 },
    pools: [{ name: "storage", usedPercent: 84 }],
  }
  expect(
    isChannelActive(
      channel("servers.v1", { hosts: [healthyHost] }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("servers.v1", {
        hosts: [
          {
            ...healthyHost,
            pools: [{ name: "storage", usedPercent: 92 }],
          },
        ],
      }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("servers.v1", {
        hosts: [
          {
            ...healthyHost,
            pools: [{ name: "storage", usedPercent: 96 }],
          },
        ],
      }),
    ),
  ).toBe(true)
  const customThresholdView = view([
    { id: "servers", channelId: "servers/live" },
  ])
  defined(customThresholdView.panels[0]).settings = {
    storageAttentionPercent: 90,
  }
  expect(
    getPanelActivity({
      view: customThresholdView,
      channels: {
        "servers/live": channel("servers.v1", {
          hosts: [
            {
              ...healthyHost,
              pools: [{ name: "storage", usedPercent: 91 }],
            },
          ],
        }),
      },
    }),
  ).toEqual({ servers: true })
})

test("GPU work is active only while a GPU has a task, and apart from server alerts", () => {
  const gpuView = view([
    { id: "gpu-work", channelId: "servers/live" },
    { id: "servers", channelId: "servers/live" },
  ])
  const getActivity = (tasks: unknown[]) =>
    getPanelActivity({
      view: gpuView,
      channels: {
        "servers/live": channel("servers.v1", {
          hosts: [
            {
              id: "nas",
              name: "NAS",
              group: "Servers",
              gpuWork: { totalCount: 2, tasks },
            },
          ],
        }),
      },
    })
  expect(
    getActivity([
      {
        name: "Web coding",
        runs: [{ gpus: [{ name: "GPU 1" }] }],
      },
    ]),
  ).toEqual({ "gpu-work": true, servers: false })
  expect(getActivity([])).toEqual({
    "gpu-work": false,
    servers: false,
  })
})

test("a scoreboard is active while a game is played, until its end time", () => {
  const game = {
    isActive: true,
    expiresAtMs: Date.now() + 60_000,
    title: "Lantern Derby",
    players: [],
  }
  expect(
    isChannelActive(channel("scoreboard.v1", game)),
  ).toBe(true)
  expect(
    isChannelActive(
      channel("scoreboard.v1", {
        ...game,
        expiresAtMs: Date.now() - 1,
      }),
    ),
  ).toBe(false)
  expect(
    isChannelActive(
      channel("scoreboard.v1", { isActive: false }),
    ),
  ).toBe(false)
})
