import { settings } from "./state.ts"

/**
 * Pointer positions in the stage's own coordinates.
 *
 * `App` turns the whole stage with `rotate(<orientation>deg)`, but a pointer
 * event reports `clientX` and `clientY` in window coordinates. On a panel
 * turned 90°, a finger that pulls inward from the stage's top edge moves
 * left across the window, so a gesture that reads `clientY` sees no travel
 * at all. Every gesture that decides a direction or a distance on the stage
 * reads its points through these helpers instead.
 *
 * Window coordinates point y down, so `rotate(θ)` maps a stage vector
 * `(x, y)` to `(x·cos θ − y·sin θ, x·sin θ + y·cos θ)`. These helpers apply
 * the inverse. Rotation is linear, so the difference of two mapped points is
 * the mapped difference, and a gesture can keep subtracting its start point.
 */

type Orientation = 0 | 90 | 180 | 270

type Vector = { x: number; y: number }

/** Exact sine and cosine for a quarter turn, so 90° never leaves 6e-17. */
const getTurn = (orientation: Orientation) =>
  ({
    0: { cos: 1, sin: 0 },
    90: { cos: 0, sin: 1 },
    180: { cos: -1, sin: 0 },
    270: { cos: 0, sin: -1 },
  })[orientation]

/** A window-coordinate vector, expressed along the turned stage's axes. */
export const toStageVector = (
  { x, y }: Vector,
  orientation: Orientation = settings.value.orientation,
): Vector => {
  const { cos, sin } = getTurn(orientation)
  return {
    x: x * cos + y * sin,
    y: -x * sin + y * cos,
  }
}

/**
 * A pointer's position along the stage's axes. Only differences between two
 * of these points are meaningful, which is all a gesture needs.
 */
export const getStagePoint = (
  event: { clientX: number; clientY: number },
  orientation?: Orientation,
): Vector =>
  toStageVector(
    { x: event.clientX, y: event.clientY },
    orientation,
  )

/**
 * How far along an element's own width the pointer is, from 0 at its start
 * edge to 1 at its end edge, on an upright or turned stage.
 *
 * The bounding box of a turned element shares its center with the element,
 * so the pointer's offset from that center maps through the turn. A quarter
 * turn swaps the box's sides, so the element's own width is the box's height.
 */
export const getStageFractionX = (
  event: { clientX: number; clientY: number },
  element: Element,
  orientation: Orientation = settings.value.orientation,
) => {
  const box = element.getBoundingClientRect()
  const width =
    orientation === 90 || orientation === 270
      ? box.height
      : box.width
  if (!(width > 0)) {
    return 0
  }
  const offset = toStageVector(
    {
      x: event.clientX - (box.left + box.width / 2),
      y: event.clientY - (box.top + box.height / 2),
    },
    orientation,
  )
  return Math.min(1, Math.max(0, offset.x / width + 0.5))
}
