/**
 * Pointer positions in the stage's own coordinates.
 *
 * `App` turns its stage with `rotate(<orientation>deg)`, but a pointer event
 * reports `clientX` and `clientY` in window coordinates. On a panel turned
 * 90°, a finger that pulls inward from the stage's top edge moves left across
 * the window, so a gesture that reads `clientY` sees no travel at all. Every
 * gesture that decides a direction or a distance on the stage reads its
 * points through these helpers instead.
 *
 * The turn is read from the element, not from the device's settings. A
 * composed page renders upright on the same panel (`DeviceViewNavigation`
 * mounts an unturned stage around it), so the setting alone would turn its
 * gestures the wrong way. `App` marks the stage it turns with
 * `data-stage-orientation`; an element outside such a stage, or inside a
 * modal dialog, is upright.
 *
 * Window coordinates point y down, so `rotate(θ)` maps a stage vector
 * `(x, y)` to `(x·cos θ − y·sin θ, x·sin θ + y·cos θ)`. These helpers apply
 * the inverse. Rotation is linear, so the difference of two mapped points is
 * the mapped difference, and a gesture can keep subtracting its start point.
 */

export type Orientation = 0 | 90 | 180 | 270

type Vector = { x: number; y: number }

type PointerLike = {
  clientX: number
  clientY: number
  currentTarget?: EventTarget | null
  target?: EventTarget | null
}

/** The data attribute `App` sets on the stage it turns. */
export const STAGE_ORIENTATION_ATTRIBUTE =
  "data-stage-orientation"

/** Exact sine and cosine for a quarter turn, so 90° never leaves 6e-17. */
const getTurn = (orientation: Orientation) =>
  ({
    0: { cos: 1, sin: 0 },
    90: { cos: 0, sin: 1 },
    180: { cos: -1, sin: 0 },
    270: { cos: 0, sin: -1 },
  })[orientation]

/** The quarter turn of the stage that holds `node`; 0 outside a turned one. */
export const getStageOrientation = (
  node: EventTarget | null | undefined,
): Orientation => {
  const element =
    node instanceof Element
      ? node
      : node instanceof Node
        ? node.parentElement
        : null
  // A modal dialog sits in the browser's top layer, which no ancestor's
  // transform reaches, so it is upright even inside a turned stage.
  const holder = element?.closest(
    `[${STAGE_ORIENTATION_ATTRIBUTE}], dialog:modal`,
  )
  const value = Number(
    holder?.getAttribute(STAGE_ORIENTATION_ATTRIBUTE),
  )
  return value === 90 || value === 180 || value === 270
    ? value
    : 0
}

/** A window-coordinate vector, expressed along a turned stage's axes. */
export const toStageVector = (
  { x, y }: Vector,
  orientation: Orientation,
): Vector => {
  const { cos, sin } = getTurn(orientation)
  return {
    x: x * cos + y * sin,
    y: -x * sin + y * cos,
  }
}

/**
 * A pointer's position along the axes of the stage its target sits in. Only
 * differences between two of these points are meaningful, which is all a
 * gesture needs.
 */
export const getStagePoint = (event: PointerLike): Vector =>
  toStageVector(
    { x: event.clientX, y: event.clientY },
    getStageOrientation(
      event.currentTarget ?? event.target,
    ),
  )

/**
 * Where the pointer is inside an element, along the element's own width and
 * height, from 0 at its start edges to 1 at its end edges, on an upright or
 * turned stage.
 *
 * The bounding box of a turned element shares its center with the element,
 * so the pointer's offset from that center maps through the turn. A quarter
 * turn swaps the box's sides, so the element's own width is the box's height.
 */
export const getStageFractions = (
  event: { clientX: number; clientY: number },
  element: Element,
) => {
  const orientation = getStageOrientation(element)
  const box = element.getBoundingClientRect()
  const isSideways =
    orientation === 90 || orientation === 270
  const width = isSideways ? box.height : box.width
  const height = isSideways ? box.width : box.height
  const offset = toStageVector(
    {
      x: event.clientX - (box.left + box.width / 2),
      y: event.clientY - (box.top + box.height / 2),
    },
    orientation,
  )
  const clamp = (value: number) =>
    Math.min(1, Math.max(0, value))
  return {
    x: width > 0 ? clamp(offset.x / width + 0.5) : 0,
    y: height > 0 ? clamp(offset.y / height + 0.5) : 0,
  }
}

/** `getStageFractions` along the element's own width only, for a slider. */
export const getStageFractionX = (
  event: { clientX: number; clientY: number },
  element: Element,
) => getStageFractions(event, element).x
