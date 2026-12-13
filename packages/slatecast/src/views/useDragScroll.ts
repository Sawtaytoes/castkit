import type { JSX } from "preact"
import { useRef } from "preact/hooks"
import {
  getStageOrientation,
  type Orientation,
  toStageVector,
} from "../stagePointer.ts"

/** A finger moves this far before a press becomes a drag, not a tap. */
const DRAG_THRESHOLD = 8

/**
 * A finger's movement along the content's own vertical axis. The stage turns
 * the content by `orientation` degrees clockwise, so on a panel turned 90° a
 * drag to the left moves the content down.
 */
export const toContentDeltaY = ({
  deltaX,
  deltaY,
  orientation,
}: {
  deltaX: number
  deltaY: number
  orientation: number
}) => {
  return toStageVector(
    { x: deltaX, y: deltaY },
    orientation as Orientation,
  ).y
}

type DragEvent = JSX.TargetedPointerEvent<HTMLElement>

/**
 * Scrolls a box with a finger drag, through pointer events. Where the touch
 * adapter for Linux WebKit cancels a native touch scroll, a dialog list that
 * runs past the glass would otherwise stay out of reach. The box needs
 * `touch-action: none` so a browser that scrolls natively does not scroll it
 * twice. A drag never ends in a tap on what lies under the finger. The
 * first finger down drives the scroll until it lifts; another finger that
 * touches and lifts meanwhile changes nothing.
 */
export const useDragScroll = () => {
  const contact = useRef<{
    pointerId: number
    startX: number
    startY: number
    scrollTop: number
  }>()
  const hasDragged = useRef(false)
  return {
    "data-castkit-scroll": "true",
    onPointerDown: (event: DragEvent) => {
      // A second finger neither takes over nor ends the drag in progress.
      // A primary pointer means no other is down, so a contact whose
      // release went unseen does not hold the box.
      if (contact.current && !event.isPrimary) {
        return
      }
      hasDragged.current = false
      if (event.pointerType === "mouse") {
        return
      }
      contact.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        scrollTop: event.currentTarget.scrollTop,
      }
    },
    onPointerMove: (event: DragEvent) => {
      const start = contact.current
      if (start?.pointerId !== event.pointerId) {
        return
      }
      const deltaX = event.clientX - start.startX
      const deltaY = event.clientY - start.startY
      if (
        !hasDragged.current &&
        Math.hypot(deltaX, deltaY) > DRAG_THRESHOLD
      ) {
        hasDragged.current = true
        // A replayed pointer the browser no longer tracks cannot be
        // captured; the drag scrolls all the same.
        try {
          event.currentTarget.setPointerCapture(
            event.pointerId,
          )
        } catch {
          // Nothing to keep: later moves still reach the box.
        }
      }
      if (hasDragged.current) {
        event.currentTarget.scrollTop =
          start.scrollTop -
          toContentDeltaY({
            deltaX,
            deltaY,
            orientation: getStageOrientation(
              event.currentTarget,
            ),
          })
      }
    },
    onPointerUp: (event: DragEvent) => {
      if (contact.current?.pointerId === event.pointerId) {
        contact.current = undefined
      }
    },
    onPointerCancel: (event: DragEvent) => {
      if (contact.current?.pointerId === event.pointerId) {
        contact.current = undefined
      }
    },
    onClickCapture: (
      event: JSX.TargetedMouseEvent<HTMLElement>,
    ) => {
      const isDragClick =
        hasDragged.current && event.detail !== 0
      hasDragged.current = false
      // Only the drag's own click, which a pointer sends with a detail of
      // 1 or more. A key on a focused button clicks with detail 0, and the
      // touch adapter sends no click after a drag, so the next key press
      // must still work.
      if (isDragClick) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
  }
}
