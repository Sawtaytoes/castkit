import type {
  ChannelSnapshot,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import { expect, test } from "vitest"
import {
  ALL_DISPLAYS,
  findAutomaticView,
} from "./automaticView.ts"

const NOW = 1_000_000

const makeView = ({
  id,
  specId,
  automaticDeviceIds,
}: {
  id: string
  specId: string
  automaticDeviceIds?: string
}): ViewDefinition => ({
  id,
  name: id,
  layout: "single",
  theme: "dark",
  access: "public",
  isControlEnabled: false,
  panels: [
    {
      id: "panel",
      specId,
      bindings: { data: id },
      settings: automaticDeviceIds
        ? { automaticDeviceIds }
        : {},
    },
  ],
})

const game: ChannelSnapshot = {
  id: "game",
  type: "scoreboard.v1",
  status: "ready",
  data: {
    isActive: true,
    expiresAtMs: NOW + 60_000,
    title: "Lantern Derby",
    players: [],
  },
}
const timers: ChannelSnapshot = {
  id: "timers",
  type: "entities.v1",
  status: "ready",
  data: {
    entities: [
      {
        id: "timer.tea",
        domain: "timer",
        name: "Tea",
        state: "active",
        attributes: {
          finishes_at: new Date(NOW + 30_000).toISOString(),
        },
        actions: [],
      },
    ],
  },
}

const find = ({
  views,
  channels = [game, timers],
  deviceId = "quick",
  colorMode = "full",
  now = NOW,
  isViewHeld = false,
}: {
  views: ViewDefinition[]
  channels?: ChannelSnapshot[]
  deviceId?: string
  colorMode?: string
  now?: number
  isViewHeld?: boolean
}) =>
  findAutomaticView({
    deviceId,
    colorMode,
    isViewHeld,
    views,
    getChannel: (id) =>
      channels.find((channel) => channel.id === id),
    now,
  })?.id

const gameForAll = makeView({
  id: "game",
  specId: "scoreboard",
  automaticDeviceIds: ALL_DISPLAYS,
})

test("a game takes every full-color display until its end time", () => {
  expect(find({ views: [gameForAll] })).toBe("game")
  expect(
    find({ views: [gameForAll], now: NOW + 60_000 }),
  ).toBeUndefined()
})

test("a game that is over or not sent yet takes no display", () => {
  expect(
    find({
      views: [gameForAll],
      channels: [{ ...game, data: { isActive: false } }],
    }),
  ).toBeUndefined()
  expect(
    find({
      views: [gameForAll],
      channels: [{ ...game, data: null }],
    }),
  ).toBeUndefined()
  expect(
    find({ views: [gameForAll], channels: [] }),
  ).toBeUndefined()
})

test.each([
  "monochrome",
  "grayscale",
  "spectra6",
])("`all` leaves out a %s display, and its own name still chooses it", (colorMode) => {
  expect(
    find({ views: [gameForAll], colorMode }),
  ).toBeUndefined()
  expect(
    find({
      views: [
        makeView({
          id: "game",
          specId: "scoreboard",
          automaticDeviceIds: "other, quick",
        }),
      ],
      colorMode,
    }),
  ).toBe("game")
})

test("a view that names no display, or other displays, never shows by itself", () => {
  expect(
    find({
      views: [
        makeView({ id: "game", specId: "scoreboard" }),
      ],
    }),
  ).toBeUndefined()
  expect(
    find({
      views: [
        makeView({
          id: "game",
          specId: "scoreboard",
          automaticDeviceIds: "other",
        }),
      ],
    }),
  ).toBeUndefined()
})

test("a running timer goes before the game, whatever the order of the views", () => {
  const timerView = makeView({
    id: "timers",
    specId: "timers",
    automaticDeviceIds: "quick",
  })
  expect(find({ views: [gameForAll, timerView] })).toBe(
    "timers",
  )
  // The timer ends first, and the game comes back.
  expect(
    find({
      views: [gameForAll, timerView],
      now: NOW + 30_000,
    }),
  ).toBe("game")
  expect(
    find({
      views: [gameForAll, timerView],
      deviceId: "other",
    }),
  ).toBe("game")
})

test("a display that a person uses keeps its view during a game, but not during a timer", () => {
  const timerView = makeView({
    id: "timers",
    specId: "timers",
    automaticDeviceIds: "quick",
  })
  expect(
    find({ views: [gameForAll], isViewHeld: true }),
  ).toBeUndefined()
  expect(
    find({
      views: [gameForAll, timerView],
      isViewHeld: true,
    }),
  ).toBe("timers")
})
