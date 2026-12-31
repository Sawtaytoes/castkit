import { expect, test } from "vitest"
import { builtinContractSchemas } from "./contracts.ts"
import {
  type ActiveScoreboard,
  getActiveScoreboard,
} from "./scoreboard.ts"

const NOW = 1_000_000
const schema = builtinContractSchemas["scoreboard.v1"]

const game: ActiveScoreboard = {
  isActive: true,
  expiresAtMs: NOW + 1000,
  title: "Lantern Derby",
  players: [
    { id: "a", name: "Amber", place: null, value: "2" },
  ],
}

test("a scoreboard shows until its end time and not at it", () => {
  expect(
    getActiveScoreboard({ data: game, now: NOW + 999 }),
  ).toBe(game)
  expect(
    getActiveScoreboard({ data: game, now: NOW + 1000 }),
  ).toBeUndefined()
  expect(
    getActiveScoreboard({
      data: { isActive: false },
      now: NOW,
    }),
  ).toBeUndefined()
  expect(
    getActiveScoreboard({ data: null, now: NOW }),
  ).toBeUndefined()
})

test("a value is text with its own label, so a game needs no points", () => {
  const player = {
    id: "a",
    name: "Amber",
    place: 1,
    value: "2",
    label: "of 3 lit",
    color: 10,
  }
  expect(
    schema.parse({ ...game, players: [player] }),
  ).toEqual({ ...game, players: [player] })
})

test("a game without an end time is refused, because it could hold a display forever", () => {
  const { expiresAtMs, ...endless } = game
  expect(expiresAtMs).toBeGreaterThan(0)
  expect(schema.safeParse(endless).success).toBe(false)
  expect(
    schema.safeParse({ isActive: false }).success,
  ).toBe(true)
})

test("only the ten numbered colors and the two known notices are accepted", () => {
  const isAccepted = (more: object) =>
    schema.safeParse({ ...game, ...more }).success
  const withColor = (color: unknown) => ({
    players: [{ ...game.players[0], color }],
  })
  expect(isAccepted(withColor(1))).toBe(true)
  expect(isAccepted(withColor(11))).toBe(false)
  expect(isAccepted(withColor("red"))).toBe(false)
  const withKind = (kind: string) => ({
    notices: [{ id: "n", kind, text: "Hello." }],
  })
  expect(isAccepted(withKind("says"))).toBe(true)
  expect(isAccepted(withKind("shout"))).toBe(false)
})
