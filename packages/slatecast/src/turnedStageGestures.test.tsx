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

/**
 * Where a point inside `container`, given in the container's own CSS pixels,
 * lands in the window. The browser lays out a probe there, so the result
 * comes from real layout, not from the formula the code under test uses.
 */
const toWindowPoint = (
  container: Element,
  { left, top }: { left: string; top: string },
) => {
  const probe = document.createElement("div")
  probe.style.cssText = `position: absolute; left: ${left}; top: ${top}; width: 0; height: 0;`
  container.append(probe)
  const box = probe.getBoundingClientRect()
  probe.remove()
  return { x: box.left, y: box.top }
}

/** A stage-axis vector, measured on the rendered `.stage`. */
const toWindowVector = ({
  x,
  y,
}: {
  x: number
  y: number
}) => {
  const stage = document.querySelector(".stage") as Element
  const origin = toWindowPoint(stage, {
    left: "0px",
    top: "0px",
  })
  const end = toWindowPoint(stage, {
    left: `${x}px`,
    top: `${y}px`,
  })
  return { x: end.x - origin.x, y: end.y - origin.y }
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
    isReleased = true,
  }: {
    stageX?: number
    stageY?: number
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
  const travel = toWindowVector({ x: stageX, y: stageY })
  // An inward move ends on the glass; a sign error would leave the window.
  const stage = document.querySelector(".stage") as Element
  expect(
    stage.contains(
      document.elementFromPoint(
        startX + travel.x,
        startY + travel.y,
      ),
    ),
  ).toBe(true)
  const at = (fraction: number) => {
    return {
      pointerId: 9,
      clientX: startX + travel.x * fraction,
      clientY: startY + travel.y * fraction,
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
      { stageX: -80 },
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
      { stageX: 80 },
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
      { stageX },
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
    const press = toWindowPoint(track, {
      left: `${fraction * 100}%`,
      top: "50%",
    })
    const user = userEvent.setup()

    await user.pointer({
      target: track,
      coords: { clientX: press.x, clientY: press.y },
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
  )("at %i°, a press %f along the track reads the same fraction", (orientation, fraction) => {
    const host = document.createElement("div")
    host.setAttribute(
      "data-stage-orientation",
      String(orientation),
    )
    host.style.cssText = `position: fixed; left: 100px; top: 100px; width: 300px; height: 300px; transform: rotate(${orientation}deg);`
    const track = document.createElement("div")
    track.style.cssText =
      "position: absolute; left: 20px; top: 140px; width: 200px; height: 20px;"
    host.append(track)
    document.body.append(host)
    try {
      const press = toWindowPoint(track, {
        left: `${fraction * 100}%`,
        top: "50%",
      })

      expect(
        getStageFractionX(
          { clientX: press.x, clientY: press.y },
          track,
        ),
      ).toBeCloseTo(fraction, 2)
    } finally {
      host.remove()
    }
  })

  test.each(
    ORIENTATIONS,
  )("inside a modal dialog on a stage turned %i°, a press reads upright", (orientation) => {
    const host = document.createElement("div")
    host.setAttribute(
      "data-stage-orientation",
      String(orientation),
    )
    host.style.cssText = `position: fixed; left: 100px; top: 100px; width: 300px; height: 300px; transform: rotate(${orientation}deg);`
    const dialog = document.createElement("dialog")
    const track = document.createElement("div")
    track.style.cssText =
      "position: relative; width: 200px; height: 20px;"
    dialog.append(track)
    host.append(dialog)
    document.body.append(host)
    try {
      // The top layer ignores the host's turn, as an enlarged print does.
      dialog.showModal()
      const press = toWindowPoint(track, {
        left: "25%",
        top: "50%",
      })

      expect(
        getStageFractionX(
          { clientX: press.x, clientY: press.y },
          track,
        ),
      ).toBeCloseTo(0.25, 2)
    } finally {
      dialog.close()
      host.remove()
    }
  })

  test("an element outside a turned stage reads upright even on a turned panel", async () => {
    await mountTurned(90)
    const track = document.createElement("div")
    track.style.cssText =
      "position: fixed; left: 40px; top: 40px; width: 200px; height: 20px;"
    document.body.append(track)
    try {
      expect(
        getStageFractionX(
          { clientX: 40 + 50, clientY: 50 },
          track,
        ),
      ).toBeCloseTo(0.25, 2)
    } finally {
      track.remove()
    }
  })
})

describe.each(
  ORIENTATIONS,
)("Touch Test on a panel turned %i°", (orientation) => {
  test("the dot lands under the finger", async () => {
    await mountTurned(orientation, { view: "touch-test" })
    const surface = document.querySelector(
      ".touch-test",
    ) as HTMLElement
    const ring = document.querySelectorAll(
      ".touch-test-target",
    )[1] as Element
    const ringBox = ring.getBoundingClientRect()
    const finger = {
      x: ringBox.left + ringBox.width / 2,
      y: ringBox.top + ringBox.height / 2,
    }

    fireEvent.pointerDown(surface, {
      pointerId: 3,
      clientX: finger.x,
      clientY: finger.y,
    })

    const dot = (
      document.querySelector(".touch-test-point") as Element
    ).getBoundingClientRect()
    expect(dot.left + dot.width / 2).toBeCloseTo(
      finger.x,
      0,
    )
    expect(dot.top + dot.height / 2).toBeCloseTo(
      finger.y,
      0,
    )
  })
})

describe("an upright composed page on a turned panel", () => {
  test("its Views drawer opens with a pull along the window", async () => {
    await mountTurned(90, { view: "external-view:0" })
    const turnedStage = document.querySelector(
      ".stage",
    ) as HTMLElement
    // `DeviceViewNavigation` mounts an unturned stage around a composed page.
    // Stand one in for it by clearing the turn this stage carries.
    turnedStage.removeAttribute("data-stage-orientation")
    turnedStage.style.transform = "none"
    turnedStage.style.inset = "0"
    turnedStage.style.left = "0"
    turnedStage.style.top = "0"
    turnedStage.style.width = "100vw"
    turnedStage.style.height = "100vh"
    const handle = screen.getByRole("button", {
      name: "Open views from left edge",
    })
    const box = handle.getBoundingClientRect()
    const start = {
      x: box.left + box.width / 2,
      y: box.top + 60,
    }

    fireEvent.pointerDown(handle, {
      pointerId: 5,
      clientX: start.x,
      clientY: start.y,
    })
    fireEvent.pointerMove(handle, {
      pointerId: 5,
      clientX: start.x + 80,
      clientY: start.y,
    })

    expect(
      screen.getByRole("dialog", { name: "Views" }),
    ).toBeVisible()
  })
})
