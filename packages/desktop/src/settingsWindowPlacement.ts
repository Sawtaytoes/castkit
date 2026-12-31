import type {
  DisplaySnapshot,
  Rectangle,
} from "./displayMatching.ts"

/** Where the settings window last was, as the desktop app saves it. */
export type SettingsWindowPlacement = {
  bounds: Rectangle
  isMaximized: boolean
}

/** The size the settings window fits in without scrolling, on a monitor that has room. */
const preferredSize = { width: 1520, height: 1200 }

/** The part of the monitor a first opening may cover. */
const largestShare = 0.92

/** Enough of the window to see it and drag it back. */
const smallestVisible = { width: 160, height: 80 }

const clamp = ({
  value,
  minimum,
  maximum,
}: {
  value: number
  minimum: number
  maximum: number
}) => Math.max(minimum, Math.min(value, maximum))

const getOverlap = (
  first: Rectangle,
  second: Rectangle,
) => ({
  width:
    Math.min(
      first.x + first.width,
      second.x + second.width,
    ) - Math.max(first.x, second.x),
  height:
    Math.min(
      first.y + first.height,
      second.y + second.height,
    ) - Math.max(first.y, second.y),
})

const getIsReachable = ({
  bounds,
  display,
}: {
  bounds: Rectangle
  display: DisplaySnapshot
}) => {
  const overlap = getOverlap(bounds, display.workArea)
  return (
    overlap.width >= smallestVisible.width &&
    overlap.height >= smallestVisible.height
  )
}

const getOverlapArea = ({
  bounds,
  display,
}: {
  bounds: Rectangle
  display: DisplaySnapshot
}) => {
  const overlap = getOverlap(bounds, display.workArea)
  return (
    Math.max(0, overlap.width) * Math.max(0, overlap.height)
  )
}

/**
 * Where the settings window opens: where the person left it, moved inside the
 * monitor it is mostly on. When that monitor is gone, or on the first
 * opening, it is centered on the display in use, large enough to show
 * everything and never larger than the display.
 */
export const placeSettingsWindow = ({
  placement,
  displays,
  currentDisplay,
}: {
  placement: SettingsWindowPlacement | null
  displays: DisplaySnapshot[]
  /** The display to open on when there is no saved place, such as the pointer's. */
  currentDisplay: DisplaySnapshot
}): Rectangle => {
  const savedDisplay =
    placement === null
      ? undefined
      : displays
          .filter((display) =>
            getIsReachable({
              bounds: placement.bounds,
              display,
            }),
          )
          .toSorted(
            (first, second) =>
              getOverlapArea({
                bounds: placement.bounds,
                display: second,
              }) -
              getOverlapArea({
                bounds: placement.bounds,
                display: first,
              }),
          )
          .at(0)
  if (placement !== null && savedDisplay !== undefined) {
    const { workArea } = savedDisplay
    const width = Math.min(
      placement.bounds.width,
      workArea.width,
    )
    const height = Math.min(
      placement.bounds.height,
      workArea.height,
    )
    return {
      x: clamp({
        value: placement.bounds.x,
        minimum: workArea.x,
        maximum: workArea.x + workArea.width - width,
      }),
      y: clamp({
        value: placement.bounds.y,
        minimum: workArea.y,
        maximum: workArea.y + workArea.height - height,
      }),
      width,
      height,
    }
  }
  const { workArea } = currentDisplay
  const width = Math.min(
    placement?.bounds.width ?? preferredSize.width,
    Math.round(workArea.width * largestShare),
  )
  const height = Math.min(
    placement?.bounds.height ?? preferredSize.height,
    Math.round(workArea.height * largestShare),
  )
  return {
    x:
      workArea.x + Math.round((workArea.width - width) / 2),
    y:
      workArea.y +
      Math.round((workArea.height - height) / 2),
    width,
    height,
  }
}
