import {
  useEffect,
  useLayoutEffect,
  useRef,
} from "preact/hooks"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import type { AnnouncementEntry } from "./announcementSpotlight.ts"
import type { SpotlightPhase } from "./TrackSpotlight.tsx"
import "./announcementSpotlight.css"

const SPOTLIGHT_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"
const ENTER_DURATION_MILLISECONDS = 320
const EXIT_DURATION_MILLISECONDS = 380

/**
 * Fullscreen temporary focus overlay for an incoming house announcement.
 *
 * Shows the announcement text in place of music track metadata, holds for the
 * configured window, and zooms smoothly back out without shifting overview cards.
 */
export const AnnouncementSpotlight = ({
  announcement,
  phase,
  isAnimated,
  onEnterComplete,
  onExitComplete,
  onDismiss,
}: {
  announcement: AnnouncementEntry
  phase: SpotlightPhase
  isAnimated: boolean
  onEnterComplete: () => void
  onExitComplete: () => void
  onDismiss: () => void
}) => {
  const surfaceReference = useRef<HTMLElement>(null)
  const stageReference = useRef<HTMLDivElement>(null)
  const onEnterCompleteReference = useRef(onEnterComplete)
  onEnterCompleteReference.current = onEnterComplete
  const onExitCompleteReference = useRef(onExitComplete)
  onExitCompleteReference.current = onExitComplete
  const onDismissReference = useRef(onDismiss)
  onDismissReference.current = onDismiss

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onDismissReference.current()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  useLayoutEffect(() => {
    if (phase === "holding") {
      return undefined
    }
    const surface = surfaceReference.current
    const stage = stageReference.current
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
    const animations = (
      phase === "entering"
        ? [
            surface.animate(
              [{ opacity: 0 }, { opacity: 1 }],
              {
                duration: ENTER_DURATION_MILLISECONDS,
                easing: SPOTLIGHT_EASING,
              },
            ),
            stage?.animate(
              [
                {
                  transform: "scale(0.92)",
                  opacity: 0,
                },
                {
                  transform: "scale(1)",
                  opacity: 1,
                },
              ],
              {
                duration: ENTER_DURATION_MILLISECONDS,
                easing: SPOTLIGHT_EASING,
              },
            ),
          ]
        : [
            surface.animate(
              [{ opacity: 1 }, { opacity: 0 }],
              {
                duration: EXIT_DURATION_MILLISECONDS,
                easing: SPOTLIGHT_EASING,
                fill: "forwards",
              },
            ),
            stage?.animate(
              [
                {
                  transform: "scale(1)",
                  opacity: 1,
                },
                {
                  transform: "scale(0.94)",
                  opacity: 0,
                },
              ],
              {
                duration: EXIT_DURATION_MILLISECONDS,
                easing: SPOTLIGHT_EASING,
                fill: "forwards",
              },
            ),
          ]
    ).filter(
      (animation): animation is Animation =>
        animation !== undefined,
    )
    void Promise.all(
      animations.map((animation) =>
        animation.finished.catch(() => undefined),
      ),
    ).then(() => {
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
      animations.forEach((animation) => {
        animation.cancel()
      })
    }
  }, [phase, announcement.id, isAnimated])

  return (
    <section
      ref={surfaceReference}
      class="announcement-spotlight"
      data-phase={phase}
      aria-label="Announcement"
    >
      <button
        type="button"
        class="announcement-spotlight-dismiss"
        aria-label="Dismiss announcement"
        onClick={onDismiss}
      />
      <div
        ref={stageReference}
        class="announcement-spotlight-stage"
        role="status"
        aria-live="polite"
      >
        <div class="announcement-spotlight-header">
          <span
            class="announcement-spotlight-badge"
            aria-hidden="true"
          >
            <Icon
              path={ICON_PATHS.announcement}
              size="54%"
            />
          </span>
          <span class="announcement-spotlight-eyebrow">
            {announcement.title || "Announcement"}
          </span>
        </div>
        <p class="announcement-spotlight-message">
          {announcement.message}
        </p>
        {announcement.target ? (
          <span class="announcement-spotlight-target">
            <Icon path={ICON_PATHS.speakers} size="16px" />
            <span>{announcement.target}</span>
          </span>
        ) : null}
      </div>
    </section>
  )
}
