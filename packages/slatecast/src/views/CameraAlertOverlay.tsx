import type { ContractData } from "@castkit/sdk/contracts"
import {
  useEffect,
  useLayoutEffect,
  useRef,
} from "preact/hooks"
import { DeferredCamerasView } from "../platform/DeferredCamerasView.tsx"
import type { SpotlightPhase } from "./TrackSpotlight.tsx"
import "./cameraAlertOverlay.css"

const OVERLAY_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"
const ENTER_DURATION_MILLISECONDS = 280
const EXIT_DURATION_MILLISECONDS = 320

/**
 * Fullscreen priority camera alert overlay mounted over `.platform-layout`.
 *
 * Takes priority above announcement text and new-track focus while an alert
 * trigger is active, without claiming grid cells or shifting overview panels.
 */
export const CameraAlertOverlay = ({
  data,
  snapshots,
  settings,
  phase,
  isAnimated,
  onEnterComplete,
  onExitComplete,
  onDismiss,
}: {
  data: ContractData["cameras.v1"]
  snapshots?: ContractData["cameras.v1"]
  settings: Record<string, unknown>
  phase: SpotlightPhase
  isAnimated: boolean
  onEnterComplete: () => void
  onExitComplete: () => void
  onDismiss: () => void
}) => {
  const surfaceReference = useRef<HTMLDivElement>(null)
  const onEnterCompleteReference = useRef(onEnterComplete)
  onEnterCompleteReference.current = onEnterComplete
  const onExitCompleteReference = useRef(onExitComplete)
  onExitCompleteReference.current = onExitComplete
  const onDismissReference = useRef(onDismiss)
  onDismissReference.current = onDismiss

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopImmediatePropagation()
        onDismissReference.current()
      }
    }
    window.addEventListener("keydown", handleKeyDown, {
      capture: true,
    })
    return () => {
      window.removeEventListener("keydown", handleKeyDown, {
        capture: true,
      })
    }
  }, [])

  useLayoutEffect(() => {
    if (phase === "holding") {
      return undefined
    }
    const surface = surfaceReference.current
    if (!surface) {
      return undefined
    }
    if (
      !isAnimated ||
      typeof surface.animate !== "function"
    ) {
      if (phase === "entering") {
        onEnterCompleteReference.current()
      } else {
        onExitCompleteReference.current()
      }
      return undefined
    }
    const status = { isCanceled: false }
    const animation =
      phase === "entering"
        ? surface.animate(
            [
              { opacity: 0, transform: "scale(0.96)" },
              { opacity: 1, transform: "scale(1)" },
            ],
            {
              duration: ENTER_DURATION_MILLISECONDS,
              easing: OVERLAY_EASING,
            },
          )
        : surface.animate(
            [
              { opacity: 1, transform: "scale(1)" },
              { opacity: 0, transform: "scale(0.97)" },
            ],
            {
              duration: EXIT_DURATION_MILLISECONDS,
              easing: OVERLAY_EASING,
              fill: "forwards",
            },
          )
    void animation.finished
      .catch(() => undefined)
      .then(() => {
        if (status.isCanceled) {
          return
        }
        if (phase === "entering") {
          onEnterCompleteReference.current()
        } else {
          onExitCompleteReference.current()
        }
      })
    return () => {
      status.isCanceled = true
      animation.cancel()
    }
  }, [phase, isAnimated])

  return (
    <div
      ref={surfaceReference}
      class="camera-alert-overlay"
      data-phase={phase}
    >
      <DeferredCamerasView
        data={data}
        snapshots={snapshots}
        settings={settings}
        isAlert
        onDismiss={onDismiss}
      />
    </div>
  )
}
