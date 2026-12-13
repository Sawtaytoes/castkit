import "./styles.css"
import { fireEvent, screen } from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { describe, expect, test } from "vitest"
import {
  buildDeviceProfile,
  buildNowPlaying,
  buildSettings,
  buildSnapshot,
} from "./__fixtures__/buildSnapshot.ts"
import { mountSlatecast } from "./__tests__/setup/mountSlatecast.tsx"
import { waitUntil } from "./__tests__/setup/slatecastServer.ts"
import { getStageFractionX } from "./stagePointer.ts"
import { scrubPositionSeconds } from "./state.ts"

/**
 * Gestures on a turned panel.
 *
 * `App` turns the whole stage with a CSS rotation, so the stage's top edge
 * sits on the window's right side at 90° and on its left side at 270°. A
 * finger that pulls inward from that edge moves across the window, not down
 * it. These tests move the pointer along the stage's own axes, converted to
 * window coordinates, and expect the same request an upright panel makes.
 */

type Orientation = 0 | 90 | 180 | 270

const ORIENTATIONS: Orientation[] = [0, 90, 180, 270]

/** A stage-axis vector, as the window sees it after `rotate(θ)`. */
const toWindowVector = (
  { x, y }: { x: number; y: number },
  orientation: Orientation,
) => {
  const radians = (orientation * Math.PI) / 180
  return {
    x: Math.round(
      x * Math.cos(radians) - y * Math.sin(radians),
    ),
    y: Math.round(
      x * Math.sin(radians) + y * Math.cos(radians),
    ),
  }
}

const views = [
  "now-playing",
  "queue",
  "calendar",
  "ambient",
  "printer-status",
  "print-queue",
  "external-view:0",
].map((clientId) => ({ name: clientId, clientId }))

const mountTurned = (
  orientation: Orientation,
  {
    view = "calendar",
    isViewHeld = false,
    hasViewDrawer = true,
  }: {
    view?: string
    isViewHeld?: boolean
    hasViewDrawer?: boolean
  } = {},
) =>
  mountSlatecast({
    snapshot: buildSnapshot({
      view,
      settings: buildSettings({ orientation, isViewHeld }),
      device: buildDeviceProfile({
        hasTouch: true,
        hasViewDrawer,
        hasPrinterNavigation: true,
        leftSwipeViewId: "ambient",
        externalViews: [
          { name: "External app", url: "about:blank" },
        ],
        views,
      }),
      data: { nowPlaying: buildNowPlaying() },
    }),
  })

/**
 * Press the center of `target`, move `stageX`/`stageY` pixels along the
 * stage's axes in two steps, then release.
 */
const dragAlongStage = (
  target: Element,
  {
    stageX = 0,
    stageY = 0,
    orientation,
    isReleased = true,
  }: {
    stageX?: number
    stageY?: number
    orientation: Orientation
    isReleased?: boolean
  },
) => {
  const bounds = target.getBoundingClientRect()
  const startX = bounds.left + bounds.width / 2
  const startY = bounds.top + bounds.height / 2
  // The finger lands on this control, not on something drawn above it.
  expect(
    target.contains(
      document.elementFromPoint(startX, startY),
    ),
  ).toBe(true)
  const at = (fraction: number) => {
    const travel = toWindowVector(
      { x: stageX * fraction, y: stageY * fraction },
      orientation,
    )
    return {
      pointerId: 9,
      clientX: startX + travel.x,
      clientY: startY + travel.y,
    }
  }
  fireEvent.pointerDown(target, at(0))
  fireEvent.pointerMove(target, at(0.5))
  fireEvent.pointerMove(target, at(1))
  if (isReleased) {
    fireEvent.pointerUp(target, at(1))
  }
}

describe.each(
  ORIENTATIONS,
)("a panel turned %i°", (orientation) => {
  test("a swipe toward the stage's bottom asks for now playing", async () => {
    const { server } = await mountTurned(orientation)

    dragAlongStage(
      document.querySelector(".stage") as Element,
      {
        stageY: 80,
        orientation,
      },
    )

    await waitUntil(() => server.commands.length > 0)
    expect(server.commands).toEqual([
      { action: "view", value: "now-playing" },
    ])
  })

  test("a swipe toward the stage's right asks for the printers", async () => {
    const { server } = await mountTurned(orientation)

    dragAlongStage(
      document.querySelector(".stage") as Element,
      {
        stageX: 80,
        orientation,
      },
    )

    await waitUntil(() => server.commands.length > 0)
    expect(server.commands).toEqual([
      { action: "view", value: "printer-status" },
    ])
  })

  test.each([
    [
      "top",
      "Pull inward from the top for audio",
      80,
      "now-playing",
    ],
    [
      "bottom",
      "Pull inward from the bottom for time",
      -80,
      "ambient",
    ],
  ] as const)("an inward pull from the stage's %s edge works over an external view", async (_edge, label, stageY, requested) => {
    const { server } = await mountTurned(orientation, {
      view: "external-view:0",
    })

    dragAlongStage(
      screen.getByRole("button", { name: label }),
      {
        stageY,
        orientation,
      },
    )

    await waitUntil(() => server.commands.length > 0)
    expect(server.commands).toEqual([
      { action: "view", value: requested },
    ])
  })

  test("an inward pull from the stage's right edge asks for the configured view", async () => {
    // The Views drawer's right edge lies over this one when both exist.
    const { server } = await mountTurned(orientation, {
      view: "external-view:0",
      hasViewDrawer: false,
    })

    dragAlongStage(
      screen.getByRole("button", {
        name: "Pull inward from the right for the configured view",
      }),
      { stageX: -80, orientation },
    )

    await waitUntil(() => server.commands.length > 0)
    expect(server.commands).toEqual([
      { action: "view", value: "ambient" },
    ])
  })

  test("a pull along the stage's top edge, not inward, asks for nothing", async () => {
    const { server } = await mountTurned(orientation, {
      view: "external-view:0",
    })

    dragAlongStage(
      screen.getByRole("button", {
        name: "Pull inward from the top for audio",
      }),
      { stageX: 80, orientation },
    )

    // Give a wrongly committed request time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(server.commands).toEqual([])
  })

  test.each([
    ["left", 80],
    ["right", -80],
  ] as const)("an inward pull from the stage's %s edge opens the Views drawer", async (edge, stageX) => {
    await mountTurned(orientation, {
      view: "external-view:0",
    })

    dragAlongStage(
      screen.getByRole("button", {
        name: `Open views from ${edge} edge`,
      }),
      { stageX, orientation },
    )

    expect(
      screen.getByRole("dialog", { name: "Views" }),
    ).toBeVisible()
  })

  test.each([
    [0, 80],
    [1, -80],
  ] as const)("an inward pull from hand-back edge %i hands the panel back", async (index, stageX) => {
    const { server } = await mountTurned(orientation, {
      view: "external-view:0",
      isViewHeld: true,
    })
    const edge = screen.getAllByRole("button", {
      name: "Return to the automatic view",
    })[index] as Element

    // The pull commits on the move. A release would also hand back as a tap,
    // so it is left out to prove the pull itself was read along the stage.
    dragAlongStage(edge, {
      stageX,
      orientation,
      isReleased: false,
    })

    await waitUntil(() => server.commands.length > 0)
    expect(server.commands).toEqual([
      { action: "view_release" },
    ])
  })
})

describe.each(
  ORIENTATIONS,
)("the seek bar on a panel turned %i°", (orientation) => {
  test.each([
    0.25, 0.75,
  ])("a press %f along the bar scrubs to that point", async (fraction) => {
    await mountSlatecast({
      snapshot: buildSnapshot({
        view: "now-playing",
        settings: buildSettings({ orientation }),
        data: {
          nowPlaying: buildNowPlaying({
            isPlaying: false,
            positionSeconds: 0,
            durationSeconds: 200,
          }),
        },
      }),
    })
    const track = screen.getByRole("slider", {
      name: "Seek",
    })
    const bounds = track.getBoundingClientRect()
    const width =
      orientation === 90 || orientation === 270
        ? bounds.height
        : bounds.width
    const offset = toWindowVector(
      { x: width * (fraction - 0.5), y: 0 },
      orientation,
    )
    const user = userEvent.setup()

    await user.pointer({
      target: track,
      coords: {
        clientX: bounds.left + bounds.width / 2 + offset.x,
        clientY: bounds.top + bounds.height / 2 + offset.y,
      },
      keys: "[MouseLeft>]",
    })

    expect(scrubPositionSeconds.value).toBeCloseTo(
      200 * fraction,
      0,
    )
  })
})

describe("a slider position on a turned stage", () => {
  test.each(
    ORIENTATIONS.flatMap((orientation) =>
      [0, 0.25, 0.5, 1].map(
        (fraction) => [orientation, fraction] as const,
      ),
    ),
  )("at %i°, a press %f along the track reads %f", (orientation, fraction) => {
    const host = document.createElement("div")
    host.style.cssText = `position: fixed; left: 100px; top: 100px; width: 300px; height: 300px; transform: rotate(${orientation}deg);`
    const track = document.createElement("div")
    track.style.cssText =
      "position: absolute; left: 20px; top: 140px; width: 200px; height: 20px;"
    host.append(track)
    document.body.append(host)
    try {
      // The point `fraction` of the way along the track's own width, at its
      // vertical middle, in the host's local coordinates.
      const local = {
        x: 20 + 200 * fraction - 150,
        y: 150 - 150,
      }
      const offset = toWindowVector(local, orientation)
      const point = {
        clientX: 250 + offset.x,
        clientY: 250 + offset.y,
      }

      expect(
        getStageFractionX(point, track, orientation),
      ).toBeCloseTo(fraction, 2)
    } finally {
      host.remove()
    }
  })
})
