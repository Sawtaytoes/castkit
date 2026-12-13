import type { TargetedPointerEvent } from "preact"
import { useRef } from "preact/hooks"
import { getStagePoint } from "./stagePointer.ts"
import { device } from "./state.ts"
import {
  beginViewSwipe,
  cancelViewSwipe,
  endViewSwipe,
  trackViewSwipe,
} from "./viewSwipe.ts"

/** Undrawn audio/time swipe regions that remain above external views. */
export const ViewSwipeEdges = ({
  viewId,
}: {
  viewId?: string
} = {}) => {
  const start = useRef<{
    edge: "top" | "bottom" | "right"
    x: number
    y: number
  } | null>(null)
  if (!device.value?.hasTouch) {
    return null
  }

  const beginPull = (
    edge: "top" | "bottom" | "right",
    event: TargetedPointerEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation()
    // The edges sit on the turned stage, so "inward" is measured along the
    // stage's axes, not the window's.
    const point = getStagePoint(event)
    start.current = {
      edge,
      x: point.x,
      y: point.y,
    }
    beginViewSwipe(event)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic test pointers and cancelled contacts cannot be captured.
    }
  }

  const edges: ("top" | "bottom" | "right")[] = device.value
    .leftSwipeViewId
    ? ["top", "bottom", "right"]
    : ["top", "bottom"]
  return (
    <div class="view-swipe-edges">
      {edges.map((edge) => (
        <button
          key={edge}
          type="button"
          class={`view-swipe-edge is-${edge}`}
          data-castkit-target={`navigation-edge:${edge}`}
          aria-label={
            edge === "top"
              ? "Pull inward from the top for audio"
              : edge === "bottom"
                ? "Pull inward from the bottom for time"
                : "Pull inward from the right for the configured view"
          }
          onPointerDown={(event) => beginPull(edge, event)}
          onPointerMove={(event) => {
            event.stopPropagation()
            trackViewSwipe(event)
          }}
          onPointerUp={(event) => {
            event.stopPropagation()
            const origin = start.current
            start.current = null
            const point = getStagePoint(event)
            const inward = origin
              ? origin.edge === "right"
                ? origin.x - point.x
                : (point.y - origin.y) *
                  (origin.edge === "top" ? 1 : -1)
              : 0
            if (
              origin &&
              inward >
                Math.abs(
                  origin.edge === "right"
                    ? point.y - origin.y
                    : point.x - origin.x,
                )
            ) {
              endViewSwipe(event, viewId)
            } else {
              cancelViewSwipe()
            }
          }}
          onPointerCancel={(event) => {
            event.stopPropagation()
            start.current = null
            cancelViewSwipe()
          }}
        />
      ))}
    </div>
  )
}
