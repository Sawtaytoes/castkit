import { describe, expect, test } from "vitest"
import {
  chooseRaceLayout,
  chooseScoreRows,
  getIsSideBySide,
  getNoticeScale,
  getScoreboardFontSize,
} from "./scoreboardLayout.ts"

const makePlayers = (count: number, name = "Amber") =>
  Array.from({ length: count }, () => ({ name }))

describe("chooseScoreRows", () => {
  test("nobody, or a box that is not measured yet, gives no rows", () => {
    expect(
      chooseScoreRows({
        players: [],
        fontSize: 20,
        width: 400,
        height: 300,
      }).visibleCount,
    ).toBe(0)
    expect(
      chooseScoreRows({
        players: makePlayers(2),
        fontSize: 20,
        width: 0,
        height: 0,
      }).visibleCount,
    ).toBe(0)
  })

  test("two players stand in one column in larger text than eight", () => {
    const box = { fontSize: 24, width: 440, height: 360 }
    const two = chooseScoreRows({
      ...box,
      players: makePlayers(2),
    })
    const eight = chooseScoreRows({
      ...box,
      players: makePlayers(8),
    })
    expect(two.columns).toBe(1)
    expect(two.visibleCount).toBe(2)
    expect(eight.visibleCount).toBe(8)
    expect(two.scale).toBeGreaterThan(eight.scale)
  })

  test("a short wide box puts players side by side", () => {
    expect(
      chooseScoreRows({
        players: makePlayers(6),
        fontSize: 20,
        width: 900,
        height: 130,
      }).columns,
    ).toBeGreaterThan(1)
  })

  test("a long name makes the text smaller", () => {
    const box = { fontSize: 24, width: 440, height: 360 }
    expect(
      chooseScoreRows({
        ...box,
        players: makePlayers(2, "Bartholomew the Second"),
      }).scale,
    ).toBeLessThan(
      chooseScoreRows({ ...box, players: makePlayers(2) })
        .scale,
    )
  })

  test("a number grows above its label when the row has room, and the name stays whole", () => {
    const box = { fontSize: 24, width: 452, height: 380 }
    const getSize = (player: {
      name: string
      value: number | string
    }) =>
      chooseScoreRows({
        ...box,
        players: [
          { ...player, label: "of 3 lit" },
          { ...player, label: "of 3 lit" },
        ],
      }).largeValueSize
    expect(
      getSize({ name: "Amber", value: 2 }),
    ).toBeGreaterThan(2.5)
    expect(
      getSize({ name: "Amber", value: "1,234,567" }),
    ).toBeNull()
    expect(
      chooseScoreRows({
        ...box,
        players: makePlayers(8),
      }).largeValueSize,
    ).toBeNull()
  })

  test("a box too small for everyone keeps a place for the count of the rest", () => {
    const { visibleCount, scale } = chooseScoreRows({
      players: makePlayers(12),
      fontSize: 20,
      width: 240,
      height: 120,
    })
    expect(visibleCount).toBeGreaterThan(0)
    expect(visibleCount).toBeLessThan(12)
    expect(scale).toBe(0.75)
  })
})

test("only a wide box puts the notices beside the scores", () => {
  expect(getIsSideBySide({ width: 800, height: 480 })).toBe(
    true,
  )
  expect(getIsSideBySide({ width: 480, height: 320 })).toBe(
    false,
  )
  expect(getIsSideBySide({ width: 800, height: 800 })).toBe(
    false,
  )
})

test("the text grows with the box and never gets too small to read", () => {
  expect(
    getScoreboardFontSize({ width: 1280, height: 720 }),
  ).toBeGreaterThan(
    getScoreboardFontSize({ width: 480, height: 320 }),
  )
  expect(
    getScoreboardFontSize({ width: 100, height: 100 }),
  ).toBe(14)
})

test("a longer notice gets smaller words", () => {
  const getScale = (
    length: number,
    isSideBySide: boolean,
  ) =>
    getNoticeScale({
      text: "a".repeat(length),
      isSideBySide,
    })
  expect(getScale(50, false)).toBe(1)
  expect(getScale(150, false)).toBeLessThan(1)
  expect(getScale(300, false)).toBeLessThan(
    getScale(150, false),
  )
  expect(getScale(300, true)).toBeGreaterThan(
    getScale(300, false),
  )
})

describe("chooseRaceLayout", () => {
  const box = { width: 480, fontSize: 25 }

  test("five short names stand in one row", () => {
    expect(
      chooseRaceLayout({
        ...box,
        names: ["Cedar", "Amber", "Birch", "Ember", "Dusk"],
      }).racersPerRow,
    ).toBe(5)
  })

  test("a long name moves the racers to two rows, not to small letters", () => {
    const { racersPerRow, scale } = chooseRaceLayout({
      ...box,
      names: [
        "Cedar",
        "Amber",
        "Birch",
        "Marmalade",
        "Dusk",
      ],
    })
    expect(racersPerRow).toBe(3)
    expect(scale).toBeGreaterThanOrEqual(0.75)
  })

  test("more than five racers never stand in one row", () => {
    expect(
      chooseRaceLayout({
        width: 2000,
        fontSize: 25,
        names: Array.from({ length: 7 }, () => "Ada"),
      }).racersPerRow,
    ).toBe(4)
  })

  test("a box that is not measured yet keeps the normal size", () => {
    expect(
      chooseRaceLayout({
        width: 0,
        fontSize: 25,
        names: ["Cedar", "Amber"],
      }),
    ).toEqual({ racersPerRow: 2, scale: 1 })
  })
})
