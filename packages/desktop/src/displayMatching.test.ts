import { describe, expect, test } from "vitest"
import {
  type DisplaySnapshot,
  findConnectedDisplay,
  matchDisplay,
  nameDisplays,
  placeWindowBounds,
  raiseModelCounts,
} from "./displayMatching.ts"

const primaryMonitor: DisplaySnapshot = {
  id: 101,
  label: "Wide Monitor",
  bounds: { x: 0, y: 0, width: 2560, height: 1440 },
  workArea: { x: 0, y: 0, width: 2560, height: 1400 },
}

const smallMonitor: DisplaySnapshot = {
  id: 202,
  label: "Small Monitor",
  bounds: { x: 2560, y: 0, width: 1024, height: 600 },
  workArea: { x: 2560, y: 0, width: 1024, height: 600 },
}

const portraitMonitor: DisplaySnapshot = {
  id: 303,
  label: "Portrait Monitor",
  bounds: { x: -1080, y: 0, width: 1080, height: 1920 },
  workArea: { x: -1080, y: 0, width: 1080, height: 1880 },
}

const displays = [
  primaryMonitor,
  smallMonitor,
  portraitMonitor,
]

describe(matchDisplay.name, () => {
  test("an id that still exists wins", () => {
    expect(
      matchDisplay({
        displays,
        placement: {
          displayId: 202,
          displayLabel: "Small Monitor",
          displayBounds: smallMonitor.bounds,
        },
        primaryDisplayId: 101,
      }),
    ).toEqual({ display: smallMonitor, matchedBy: "id" })
  })

  test("a renumbered monitor is found by its label and bounds", () => {
    expect(
      matchDisplay({
        displays,
        placement: {
          displayId: 999,
          displayLabel: "Small Monitor",
          displayBounds: smallMonitor.bounds,
        },
        primaryDisplayId: 101,
      }),
    ).toEqual({
      display: smallMonitor,
      matchedBy: "label-and-bounds",
    })
  })

  test("a renumbered monitor that moved in the arrangement is found by label and size", () => {
    expect(
      matchDisplay({
        displays,
        placement: {
          displayId: 999,
          displayLabel: "Small Monitor",
          displayBounds: {
            x: -1024,
            y: 200,
            width: 1024,
            height: 600,
          },
        },
        primaryDisplayId: 101,
      }),
    ).toEqual({
      display: smallMonitor,
      matchedBy: "label-and-size",
    })
  })

  test("label and size do not guess between two monitors of one model", () => {
    const twinLeft: DisplaySnapshot = {
      ...smallMonitor,
      id: 1,
      bounds: { x: 0, y: 0, width: 1024, height: 600 },
    }
    const twinRight: DisplaySnapshot = {
      ...smallMonitor,
      id: 2,
      bounds: { x: 1024, y: 0, width: 1024, height: 600 },
    }
    expect(
      matchDisplay({
        displays: [twinLeft, twinRight],
        placement: {
          displayId: 999,
          displayLabel: "Small Monitor",
          displayBounds: {
            x: 5000,
            y: 0,
            width: 1024,
            height: 600,
          },
        },
        primaryDisplayId: 1,
      }),
    ).toEqual({
      display: twinLeft,
      matchedBy: "primary-fallback",
    })
  })

  test("a renamed monitor at the same bounds is found by bounds", () => {
    expect(
      matchDisplay({
        displays,
        placement: {
          displayId: 999,
          displayLabel: "Generic PnP Monitor",
          displayBounds: portraitMonitor.bounds,
        },
        primaryDisplayId: 101,
      }),
    ).toEqual({
      display: portraitMonitor,
      matchedBy: "bounds",
    })
  })

  test("a monitor that is gone falls back to the primary display", () => {
    expect(
      matchDisplay({
        displays,
        placement: {
          displayId: 999,
          displayLabel: "Unplugged Monitor",
          displayBounds: {
            x: 9000,
            y: 0,
            width: 800,
            height: 480,
          },
        },
        primaryDisplayId: 101,
      }),
    ).toEqual({
      display: primaryMonitor,
      matchedBy: "primary-fallback",
    })
  })
})

describe(placeWindowBounds.name, () => {
  test("a window keeps its bounds on an unchanged display", () => {
    expect(
      placeWindowBounds({
        placement: {
          displayBounds: smallMonitor.bounds,
          windowBounds: {
            x: 2600,
            y: 20,
            width: 800,
            height: 500,
          },
        },
        display: smallMonitor,
      }),
    ).toEqual({ x: 2600, y: 20, width: 800, height: 500 })
  })

  test("a window follows its monitor to a new position in the arrangement", () => {
    expect(
      placeWindowBounds({
        placement: {
          displayBounds: {
            x: -1024,
            y: 0,
            width: 1024,
            height: 600,
          },
          windowBounds: {
            x: -1000,
            y: 10,
            width: 600,
            height: 400,
          },
        },
        display: smallMonitor,
      }),
    ).toEqual({ x: 2584, y: 10, width: 600, height: 400 })
  })

  test("a window larger than the fallback display is shrunk to fit its work area", () => {
    expect(
      placeWindowBounds({
        placement: {
          displayBounds: primaryMonitor.bounds,
          windowBounds: {
            x: 100,
            y: 100,
            width: 2000,
            height: 1200,
          },
        },
        display: smallMonitor,
      }),
    ).toEqual({ x: 2560, y: 0, width: 1024, height: 600 })
  })
})

describe(findConnectedDisplay.name, () => {
  const placement = {
    displayId: 202,
    displayLabel: smallMonitor.label,
    displayBounds: smallMonitor.bounds,
  }

  test("a monitor whose id changed is still connected", () => {
    expect(
      findConnectedDisplay({
        displays,
        placement: { ...placement, displayId: 999 },
        primaryDisplayId: 101,
      })?.id,
    ).toBe(202)
  })

  test("a missing monitor is not connected, whatever the primary display is", () => {
    expect(
      findConnectedDisplay({
        displays: [primaryMonitor],
        placement,
        primaryDisplayId: 101,
      }),
    ).toBeNull()
    expect(
      findConnectedDisplay({
        displays: [],
        placement,
        primaryDisplayId: 101,
      }),
    ).toBeNull()
  })

  const twin: DisplaySnapshot = {
    ...smallMonitor,
    id: 203,
    bounds: { ...smallMonitor.bounds, x: 3584 },
    workArea: { ...smallMonitor.workArea, x: 3584 },
  }
  const modelCounts = raiseModelCounts({
    modelCounts: new Map(),
    displays: [...displays, twin],
  })
  const findId = (connected: DisplaySnapshot[]) =>
    findConnectedDisplay({
      displays: connected,
      placement,
      primaryDisplayId: 101,
      modelCounts,
    })?.id

  test("the other monitor of the same model is not taken for a missing one", () => {
    expect(findId([primaryMonitor, twin])).toBeUndefined()
  })

  test("a monitor in its own place is found with a new id, whatever became of its twin", () => {
    const renumbered = { ...smallMonitor, id: 999 }
    // Unplugged for good, turned, or at another scale.
    ;[
      [],
      [
        {
          ...twin,
          bounds: {
            ...twin.bounds,
            width: 600,
            height: 1024,
          },
        },
      ],
      [
        {
          ...twin,
          bounds: {
            ...twin.bounds,
            width: 1280,
            height: 750,
          },
        },
      ],
    ].forEach((others) => {
      expect(
        findId([primaryMonitor, renumbered, ...others]),
      ).toBe(999)
    })
  })

  test("a monitor without a name is found in its own place after another one like it is gone", () => {
    const desk = { ...primaryMonitor, label: "" }
    const television = {
      ...desk,
      id: 102,
      bounds: { ...desk.bounds, x: 2560 },
    }
    expect(
      findConnectedDisplay({
        displays: [{ ...desk, id: 999 }],
        placement: {
          displayId: desk.id,
          displayLabel: "",
          displayBounds: desk.bounds,
        },
        primaryDisplayId: 999,
        modelCounts: raiseModelCounts({
          modelCounts: new Map(),
          displays: [desk, television],
        }),
      })?.id,
    ).toBe(999)
  })

  test("both monitors of the same model are told apart by place when every id is new", () => {
    expect(
      findId([
        { ...primaryMonitor, id: 1 },
        { ...twin, id: 2 },
        { ...smallMonitor, id: 3 },
      ]),
    ).toBe(3)
  })

  test("a monitor is found when Windows gives it an id that another one had", () => {
    expect(
      findId([
        { ...primaryMonitor, id: 303 },
        { ...smallMonitor, id: 101 },
        { ...twin, id: 1 },
      ]),
    ).toBe(101)
  })
})

describe(raiseModelCounts.name, () => {
  test("keeps the most monitors of one model that were connected at once", () => {
    const twinMonitor = { ...smallMonitor, id: 203 }
    const counts = [
      [smallMonitor],
      [smallMonitor, twinMonitor, primaryMonitor],
      [twinMonitor],
      [],
    ].reduce(
      (modelCounts, connected) =>
        raiseModelCounts({
          modelCounts,
          displays: connected,
        }),
      new Map() as ReturnType<typeof raiseModelCounts>,
    )
    expect([...counts]).toEqual([
      ["Small Monitor 1024x600", 2],
      ["Wide Monitor 2560x1440", 1],
    ])
  })
})

describe(nameDisplays.name, () => {
  test("displays are named by where they stand, whatever order Electron gives", () => {
    expect(
      nameDisplays({
        displays,
        primaryDisplayId: 101,
      }).map(({ id, isPrimary, name }) => ({
        id,
        isPrimary,
        name,
      })),
    ).toEqual([
      {
        id: 303,
        isPrimary: false,
        name: "Left: Portrait Monitor (1080 x 1920)",
      },
      {
        id: 101,
        isPrimary: true,
        name: "Center: Wide Monitor (2560 x 1440)",
      },
      {
        id: 202,
        isPrimary: false,
        name: "Right: Small Monitor (1024 x 600)",
      },
    ])
  })
})
