import { render } from "@testing-library/preact"
import {
  afterAll,
  afterEach,
  beforeAll,
  expect,
  inject,
  test,
  vi,
} from "vitest"
import { page } from "vitest/browser"
import { SCREENSHOT_EPOCH_MILLIS } from "../stories/freezeClockUnderAutomation.ts"
import {
  CHECK_NOTICE,
  LONG_NOTICE,
  makeScoreboard,
  makeScoreboardOrder,
  makeScoreboardPlayers,
  makeScoreboardSnapshot,
  SAYS_NOTICE,
} from "./__fixtures__/scoreboardFixture.ts"
import { DisplayComposition } from "./PlatformApp.tsx"
import "../styles.css"
import "./platform.css"

/**
 * Visual-regression shots of the scoreboard on the panel sizes where it
 * changes shape. Run by `pnpm vrt:capture` only. The file names are the
 * baseline keys.
 */

const PANELS = [
  [480, 480],
  [480, 320],
  [800, 480],
  [1280, 720],
  // The same panels hung upright.
  [320, 480],
  [480, 800],
  [720, 1280],
] as const

const RACE = {
  subtitle: "Race 2",
  order: makeScoreboardOrder(5),
}
const STATES = {
  scores: () => makeScoreboard(),
  race: () => makeScoreboard(RACE),
  says: () =>
    makeScoreboard({ ...RACE, notices: [SAYS_NOTICE] }),
  check: () =>
    makeScoreboard({ ...RACE, notices: [CHECK_NOTICE] }),
  "long-answer": () =>
    makeScoreboard({
      notices: [LONG_NOTICE, CHECK_NOTICE],
    }),
  "eight-players": () =>
    makeScoreboard({
      ...RACE,
      order: makeScoreboardOrder(7),
      players: makeScoreboardPlayers(8).map(
        (player, index) => ({
          ...player,
          isUnsure: index === 2,
          place: null,
        }),
      ),
    }),
  "six-players": () =>
    makeScoreboard({
      players: makeScoreboardPlayers(6),
      notices: [CHECK_NOTICE],
    }),
  "not-points": () =>
    makeScoreboard({
      subtitle: "",
      players: makeScoreboardPlayers(2).map(
        (player, index) => ({
          ...player,
          label: "of 3 lit",
          value: String(2 - index),
        }),
      ),
    }),
  final: () =>
    makeScoreboard({
      subtitle: "Final score",
      result: "Amber wins",
      players: makeScoreboardPlayers(4).map(
        (player, index) => ({
          ...player,
          isTurn: false,
          isWinner: index === 0,
        }),
      ),
    }),
}

beforeAll(() => {
  vi.useFakeTimers({
    now: SCREENSHOT_EPOCH_MILLIS,
    toFake: ["Date"],
  })
})

afterAll(() => {
  vi.useRealTimers()
})

afterEach(() => page.viewport(414, 896))

const shots = Object.entries(STATES).flatMap(
  ([name, makeData]) =>
    PANELS.map(
      ([width, height]) =>
        [name, width, height, makeData] as const,
    ),
)

test.each(
  shots,
)("the scoreboard: %s at %dx%d", async (name, width, height, makeData) => {
  await page.viewport(width, height)
  document.documentElement.dataset.scheme = "dark"
  render(
    <main
      class="platform"
      data-device="true"
      data-scheme="dark"
    >
      <DisplayComposition
        snapshot={makeScoreboardSnapshot(makeData())}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await expect
    .poll(
      () =>
        document.querySelectorAll(".scoreboard-player")
          .length,
    )
    .toBeGreaterThan(0)
  await document.fonts.ready
  await new Promise((onFrame) =>
    requestAnimationFrame(() => onFrame(undefined)),
  )
  await page.screenshot({
    path: `${inject("vrtActualDir")}/platform/scoreboard-${name}-${width}x${height}.png`,
    element: document.body,
  })
})
