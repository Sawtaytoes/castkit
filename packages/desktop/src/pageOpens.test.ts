import { describe, expect, test } from "vitest"
import {
  includeWindowPages,
  readSavedPageOpens,
  recordPageOpen,
} from "./pageOpens.ts"

const house = {
  path: "/screen/house",
  count: 3,
  lastOpenedAt: 100,
}
const clock = {
  path: "/view/clock",
  count: 1,
  lastOpenedAt: 200,
}

describe(recordPageOpen.name, () => {
  test("counts a page again, and adds a new one", () => {
    expect(
      recordPageOpen({
        pageOpens: [house, clock],
        path: "/screen/house",
        openedAt: 300,
      }),
    ).toEqual([
      { ...house, count: 4, lastOpenedAt: 300 },
      clock,
    ])
    expect(
      recordPageOpen({
        pageOpens: [],
        path: "/view/clock",
        openedAt: 200,
      }),
    ).toEqual([clock])
  })

  test("forgets the page unused for longest once fifty are kept", () => {
    const pageOpens = Array.from(
      { length: 50 },
      (_, index) => ({
        path: `/view/${index}`,
        count: 1,
        lastOpenedAt: index,
      }),
    )
    const paths = recordPageOpen({
      pageOpens,
      path: "/view/new",
      openedAt: 99,
    }).map((entry) => entry.path)
    expect(paths).toHaveLength(50)
    expect(paths).toContain("/view/new")
    expect(paths).not.toContain("/view/0")
  })
})

describe(includeWindowPages.name, () => {
  test("puts the most opened first, and adds pages that only have a window", () => {
    expect(
      includeWindowPages({
        pageOpens: [clock, house],
        windowPaths: [
          "/screen/house",
          "/view/map",
          "/view/map",
        ],
      }).map((entry) => entry.path),
    ).toEqual(["/screen/house", "/view/clock", "/view/map"])
  })
})

describe(readSavedPageOpens.name, () => {
  test("skips a damaged entry, and reads a missing history as empty", () => {
    expect(
      readSavedPageOpens([
        house,
        { path: "/view/x" },
        { ...house, count: 1 },
      ]),
    ).toEqual([house])
    expect(readSavedPageOpens(undefined)).toEqual([])
  })
})
