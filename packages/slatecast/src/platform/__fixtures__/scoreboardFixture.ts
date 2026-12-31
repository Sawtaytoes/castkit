import type { ActiveScoreboard } from "@castkit/sdk/scoreboard"
import type { DisplaySnapshot } from "../protocol.ts"

const NAMES = [
  "Amber",
  "Robin",
  "Teal",
  "Sam",
  "Ember",
  "Juno",
  "Willow",
  "Finch",
]
const SCORES = [31, 27, 24, 18, 12, 9, 7, 4]
const COLORS = [6, 9, 2, 5, 8, 1, 7, 4]

export const makeScoreboardPlayers = (
  count: number,
): ActiveScoreboard["players"] =>
  NAMES.slice(0, count).map((name, index) => ({
    id: `seat-${index + 1}`,
    name,
    place: index + 1,
    value: String(SCORES[index]),
    isTurn: index === 1,
    isUnsure: false,
    isWinner: false,
    color: COLORS[index],
  }))

export const makeScoreboardOrder = (
  count: number,
): NonNullable<ActiveScoreboard["order"]> =>
  [
    "Fern",
    "Coral",
    "Sky",
    "Plum",
    "Honey",
    "Pebble",
    "Maple",
  ]
    .slice(0, count)
    .map((name, index) => ({
      id: name.toLowerCase(),
      name,
      place: null,
      isUnsure: false,
      isOut: index === count - 1 && count > 5,
      color: [5, 1, 7, 9, 3, 8, 2][index],
    }))

export const SAYS_NOTICE = {
  id: "says-1",
  kind: "says" as const,
  text: "Race 2 is over. Fern was first, and Coral was second.",
}
export const CHECK_NOTICE = {
  id: "twice",
  kind: "check" as const,
  text: "Teal has moved twice. Robin has not had a turn.",
}
/** As long as a spoken answer about a rule gets. */
export const LONG_NOTICE = {
  id: "says-2",
  kind: "says" as const,
  text: "Yes. A lantern that stands on the bridge still counts for the player who lit it, but only until the end of this round. After that, it goes back to the harbor, and nobody gets the two extra points for it, even when the bridge is closed by a storm card.",
}

/** An invented game, an hour before its end time. */
export const makeScoreboard = (
  more: Partial<ActiveScoreboard> = {},
): ActiveScoreboard => ({
  isActive: true,
  expiresAtMs: Date.now() + 3_600_000,
  title: "Lantern Derby",
  subtitle: "Round 3",
  players: makeScoreboardPlayers(4),
  order: [],
  notices: [],
  ...more,
})

export const makeScoreboardSnapshot = (
  data: DisplaySnapshot["channels"][string]["data"],
): DisplaySnapshot => ({
  target: { kind: "view", id: "scoreboard" },
  canControl: false,
  view: {
    id: "scoreboard",
    name: "Scoreboard",
    layout: "single",
    theme: "dark",
    access: "public",
    isControlEnabled: false,
    panels: [
      {
        id: "score",
        specId: "scoreboard",
        bindings: { data: "score" },
        settings: { automaticDeviceIds: "all" },
      },
    ],
  },
  channels: {
    score: {
      id: "score",
      type: "scoreboard.v1",
      status: "ready",
      data,
    },
  },
})
