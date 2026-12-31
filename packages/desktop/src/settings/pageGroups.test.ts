import { describe, expect, test } from "vitest"
import type { CastkitPage } from "../castkitTargets.ts"
import {
  describeScreenViews,
  groupPages,
} from "./pageGroups.ts"

const view = (id: string, name: string): CastkitPage => ({
  kind: "view",
  id,
  name,
  path: `/view/${id}`,
  isPinProtected: false,
  viewIds: [],
  displaySizes: [],
})

const screen = (
  id: string,
  name: string,
  viewIds: string[],
): CastkitPage => ({
  kind: "screen",
  id,
  name,
  path: `/screen/${id}`,
  isPinProtected: true,
  viewIds,
  displaySizes: [],
})

const pages = [
  screen("house", "House", ["lights", "rip-deck"]),
  screen("working", "Activity", [
    "rip-deck",
    "now-playing",
  ]),
  view("lights", "Lights"),
  view("rip-deck", "Rip-Deck"),
  view("now-playing", "Now Playing"),
  view("kiosk-now-playing", "Now Playing"),
]

const summarize = (query: string) =>
  groupPages({ pages, query, openedPaths: [] }).map(
    (group) => [
      group.heading,
      group.entries.map(
        (entry) => `${entry.page.name} | ${entry.detail}`,
      ),
    ],
  )

describe(groupPages.name, () => {
  test("screens come first, then each screen's views, then the views on no screen", () => {
    expect(summarize("")).toEqual([
      [
        "Screens",
        [
          "House | 2 views: Lights and Rip-Deck",
          "Activity | 2 views: Rip-Deck and Now Playing",
        ],
      ],
      [
        "On the House screen",
        [
          "Lights | /view/lights",
          "Rip-Deck | /view/rip-deck",
        ],
      ],
      [
        "On the Activity screen",
        [
          "Rip-Deck | /view/rip-deck",
          "Now Playing | /view/now-playing",
        ],
      ],
      [
        "Not on a screen",
        ["Now Playing | /view/kiosk-now-playing"],
      ],
    ])
  })

  test("the search matches every word, in names, ids, paths, and the screen a view is on", () => {
    expect(summarize("now activity")).toEqual([
      [
        "Screens",
        ["Activity | 2 views: Rip-Deck and Now Playing"],
      ],
      [
        "On the Activity screen",
        ["Now Playing | /view/now-playing"],
      ],
    ])
    expect(summarize("KIOSK")).toEqual([
      [
        "Not on a screen",
        ["Now Playing | /view/kiosk-now-playing"],
      ],
    ])
    expect(summarize("nothing like this")).toEqual([])
  })

  test("a server with no screens lists its views under one heading", () => {
    expect(
      groupPages({
        pages: [view("clock", "Clock")],
        query: "",
        openedPaths: [],
      }).map((group) => group.heading),
    ).toEqual(["Views"])
  })
})

describe("pages for this computer", () => {
  const watch = {
    ...screen("watch", "Watch", ["watch-face"]),
    displaySizes: [{ width: 200, height: 200 }],
  }
  const wall = {
    ...screen("wall", "Wall", ["lights"]),
    displaySizes: [
      { width: 200, height: 200 },
      { width: 1024, height: 600 },
    ],
  }
  const sizedPages = [
    watch,
    wall,
    view("watch-face", "Watch face"),
    view("lights", "Lights"),
    {
      ...view("badge", "Badge"),
      displaySizes: [{ width: 296, height: 128 }],
    },
  ]
  const readGroups = (openedPaths: string[], query = "") =>
    groupPages({
      pages: sizedPages,
      query,
      openedPaths,
    }).map((group) => [
      group.heading,
      group.entries.map((entry) => entry.page.name),
    ])

  test("a page made only for small displays comes last, with the views only it shows", () => {
    expect(readGroups([])).toEqual([
      ["Screens", ["Wall"]],
      ["On the Wall screen", ["Lights"]],
      [
        "Made for small displays",
        ["Watch", "Watch face", "Badge"],
      ],
    ])
  })

  test("the pages this computer opens most come first, in that order", () => {
    expect(
      readGroups([
        "/view/lights",
        "/view/removed",
        "/screen/watch",
      ])[0],
    ).toEqual([
      "Opened most on this computer",
      ["Lights", "Watch"],
    ])
  })

  test("a view made for a large display stays with the others, even when only a small screen shows it", () => {
    expect(
      groupPages({
        pages: [
          watch,
          {
            ...view("watch-face", "Watch face"),
            displaySizes: [{ width: 1920, height: 1080 }],
          },
        ],
        query: "",
        openedPaths: [],
      }).map((group) => [
        group.heading,
        group.entries.map((entry) => entry.page.name),
      ]),
    ).toEqual([
      ["Views", ["Watch face"]],
      ["Made for small displays", ["Watch"]],
    ])
  })

  test("at most six opened pages are shown", () => {
    const pages = Array.from({ length: 8 }, (_, index) =>
      view(`page-${index}`, `Page ${index}`),
    )
    expect(
      groupPages({
        pages,
        query: "",
        openedPaths: pages.map((page) => page.path),
      })[0].entries.map((entry) => entry.page.name),
    ).toEqual(pages.slice(0, 6).map((page) => page.name))
  })

  test("the search filters the opened pages and the small ones too", () => {
    expect(readGroups(["/view/lights"], "badge")).toEqual([
      ["Made for small displays", ["Badge"]],
    ])
  })
})

describe(describeScreenViews.name, () => {
  test("names up to three views and counts the rest", () => {
    expect(describeScreenViews([])).toBe("Screen")
    expect(describeScreenViews(["Clock"])).toBe(
      "1 view: Clock",
    )
    expect(describeScreenViews(["A", "B", "C"])).toBe(
      "3 views: A, B, and C",
    )
    expect(
      describeScreenViews(["A", "B", "C", "D", "E"]),
    ).toBe("5 views: A, B, C, and 2 more")
  })
})
