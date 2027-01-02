import {
  type ActiveScoreboard,
  SCOREBOARD_LIFETIME_MS,
} from "@castkit/sdk/scoreboard"
import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import { expect, test } from "vitest"
import {
  CHECK_NOTICE,
  LONG_NOTICE,
  makeScoreboard,
  makeScoreboardOrder,
  makeScoreboardPlayers,
  SAYS_NOTICE,
} from "./__fixtures__/scoreboardFixture.ts"
import {
  type DisplayProperties,
  DisplayPropertiesContext,
} from "./displayProperties.ts"
import { ScoreboardView } from "./ScoreboardView.tsx"
import "../styles.css"
import "./platform.css"

const renderGame = ({
  data = makeScoreboard(),
  width = 480,
  height = 480,
  repaint = "instant",
  now = Date.now(),
}: {
  data?: ActiveScoreboard
  width?: number
  height?: number
  repaint?: DisplayProperties["repaint"]
  now?: number
} = {}) =>
  render(
    <DisplayPropertiesContext.Provider
      value={{ delivery: "browser", repaint }}
    >
      <main
        class="platform"
        style={{ width, height, overflow: "hidden" }}
      >
        <ScoreboardView data={data} now={now} />
      </main>
    </DisplayPropertiesContext.Provider>,
  )

/** Every selected element ends inside the box of the scoreboard. */
const expectInside = (selector: string) => {
  const box = document
    .querySelector(".scoreboard")
    ?.getBoundingClientRect()
  const elements = Array.from(
    document.querySelectorAll(selector),
  )
  expect(elements.length).toBeGreaterThan(0)
  elements.forEach((element) => {
    const { bottom, right } =
      element.getBoundingClientRect()
    expect(bottom).toBeLessThanOrEqual(
      (box?.bottom ?? 0) + 1,
    )
    expect(right).toBeLessThanOrEqual((box?.right ?? 0) + 1)
  })
}

test.each([
  [480, 480],
  [480, 320],
  [800, 480],
  [1280, 720],
  [320, 480],
  [480, 800],
  [720, 1280],
])("eight players and seven racers all fit at %dx%d", async (width, height) => {
  renderGame({
    width,
    height,
    data: makeScoreboard({
      players: makeScoreboardPlayers(8),
      order: makeScoreboardOrder(7),
    }),
  })
  await waitFor(() =>
    expect(
      document.querySelectorAll(".scoreboard-player"),
    ).toHaveLength(8),
  )
  await waitFor(() => {
    expectInside(".scoreboard-player")
    expectInside(".scoreboard-race li")
  })
  expect(screen.queryByText(/more$/)).toBeNull()
})

const LONG_NAMES = [
  "Bartholomew Fox",
  "Wilhelmina Tern",
  "Theodora Finch",
  "Maximilian Roe",
  "Josephine Wren",
  "Sebastian Lark",
]

test.each([
  [480, 480],
  [480, 320],
  [800, 480],
  [320, 480],
])("six players with long names and a notice all show at %dx%d", async (width, height) => {
  renderGame({
    width,
    height,
    data: makeScoreboard({
      notices: [CHECK_NOTICE],
      players: makeScoreboardPlayers(6).map(
        (player, index) => ({
          ...player,
          name: LONG_NAMES[index] ?? player.name,
        }),
      ),
    }),
  })
  await waitFor(() => {
    expect(
      document.querySelectorAll(".scoreboard-player"),
    ).toHaveLength(6)
    expectInside(".scoreboard-player")
    expectInside(".scoreboard-value")
  })
  expect(screen.queryByText(/more$/)).toBeNull()
})

test.each([
  [480, 480],
  [480, 320],
  [480, 800],
  [720, 1280],
])("the word Turn never cuts a short name at %dx%d", async (width, height) => {
  renderGame({
    width,
    height,
    data: makeScoreboard({
      notices: [CHECK_NOTICE],
      players: makeScoreboardPlayers(6),
    }),
  })
  await waitFor(() => {
    const names = Array.from(
      document.querySelectorAll(".scoreboard-name"),
    )
    expect(names).toHaveLength(6)
    names.forEach((name) => {
      expect(name.scrollWidth).toBeLessThanOrEqual(
        name.clientWidth,
      )
    })
    const row = document
      .querySelector(".scoreboard-who:has(small)")
      ?.getBoundingClientRect()
    const word = screen
      .getByText("Turn")
      .getBoundingClientRect()
    expect(word.bottom).toBeLessThanOrEqual(
      (row?.bottom ?? 0) + 1,
    )
  })
})

test("a racer's name is not cut in a small box", async () => {
  renderGame({
    data: makeScoreboard({
      order: makeScoreboardOrder(5).map((racer, index) => ({
        ...racer,
        name:
          ["Cedar", "Amber", "Birch", "Marmalade"][index] ??
          racer.name,
      })),
    }),
  })
  await screen.findByText("Marmalade")
  await waitFor(() =>
    Array.from(
      document.querySelectorAll(".scoreboard-race li"),
    ).forEach((racer) => {
      expect(racer.scrollWidth).toBeLessThanOrEqual(
        racer.clientWidth,
      )
    }),
  )
})

test("a box too small for everyone says how many are left out", async () => {
  renderGame({
    width: 240,
    height: 160,
    data: makeScoreboard({
      players: makeScoreboardPlayers(8),
    }),
  })
  const more = await screen.findByText(/^and \d more$/)
  const shownCount = document.querySelectorAll(
    ".scoreboard-player",
  ).length
  expect(more.textContent).toBe(
    `and ${8 - shownCount} more`,
  )
})

test("a value that is not points shows its label, and an unsure value is marked", async () => {
  renderGame({
    data: makeScoreboard({
      players: makeScoreboardPlayers(2).map(
        (player, index) => ({
          ...player,
          value: "2",
          label: "of 3 lit",
          isUnsure: index === 0,
        }),
      ),
    }),
  })
  expect(
    await screen.findAllByText("of 3 lit"),
  ).toHaveLength(2)
  expect(screen.getAllByTitle("Not sure")).toHaveLength(1)
})

test("a long answer keeps every word inside a small panel", async () => {
  renderGame({
    data: makeScoreboard({ notices: [LONG_NOTICE] }),
  })
  const words = await screen.findByText(LONG_NOTICE.text)
  expect(screen.getByText("The referee says")).toBeTruthy()
  await waitFor(() => {
    expectInside(".scoreboard-notice")
    expect(words.scrollHeight).toBeLessThanOrEqual(
      words.clientHeight + 1,
    )
  })
})

test("a small panel shows the first notice and counts the others", async () => {
  renderGame({
    data: makeScoreboard({
      notices: [SAYS_NOTICE, CHECK_NOTICE],
    }),
  })
  expect(
    await screen.findByText(
      "The referee says (and 1 more)",
    ),
  ).toBeTruthy()
  expect(screen.queryByText(CHECK_NOTICE.text)).toBeNull()
})

test("a slow panel leaves out words that are gone before it has drawn them", async () => {
  renderGame({
    repaint: "slow",
    data: makeScoreboard({
      notices: [SAYS_NOTICE, CHECK_NOTICE],
    }),
  })
  expect(
    await screen.findByText(CHECK_NOTICE.text),
  ).toBeTruthy()
  expect(screen.queryByText(SAYS_NOTICE.text)).toBeNull()
})

test("a super-slow panel names no turn", async () => {
  renderGame()
  expect(await screen.findByText("Turn")).toBeTruthy()
  document.body.replaceChildren()
  renderGame({ repaint: "super-slow" })
  expect(await screen.findByText("Robin")).toBeTruthy()
  expect(screen.queryByText("Turn")).toBeNull()
})

test("a finished game names its winner", async () => {
  renderGame({
    data: makeScoreboard({ result: "Amber wins" }),
  })
  expect(await screen.findByText("Amber wins")).toBeTruthy()
})

test("a game past its end time is not drawn", () => {
  const data = makeScoreboard()
  renderGame({ data, now: data.expiresAtMs })
  expect(screen.getByText("No game right now")).toBeTruthy()
  expect(screen.queryByText("Amber")).toBeNull()
})

test("a display whose clock is behind lets go of an old score, and shows the next one", () => {
  const displayNow = 1_000_000
  const draw = (
    minutes: number,
    data: ActiveScoreboard,
  ) => (
    <ScoreboardView
      data={data}
      now={displayNow + minutes * 60_000}
    />
  )
  const old = makeScoreboard()
  const { rerender } = render(draw(0, old))
  expect(screen.getByText("Lantern Derby")).toBeVisible()
  rerender(draw(SCOREBOARD_LIFETIME_MS / 60_000 - 1, old))
  expect(screen.getByText("Lantern Derby")).toBeVisible()
  rerender(draw(SCOREBOARD_LIFETIME_MS / 60_000, old))
  expect(
    screen.getByText("No game right now"),
  ).toBeVisible()
  rerender(
    draw(16, { ...old, expiresAtMs: old.expiresAtMs + 1 }),
  )
  expect(screen.getByText("Lantern Derby")).toBeVisible()
})
