import { createPortal } from "preact/compat"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import { safeMediaUrl } from "../platform/protocol.ts"
import {
  computeArtworkFlipTransform,
  computeSpotlightClipInset,
} from "./trackSpotlight.ts"

const SPOTLIGHT_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"
const ENTER_DURATION_MILLISECONDS = 360
const EXIT_DURATION_MILLISECONDS = 460
const FULL_CLIP_INSET = "inset(0px 0px 0px 0px round 16px)"

/** Track fields displayed during temporary fullscreen focus. */
export type SpotlightTrack = {
  key: string
  title: string
  artist: string
  album?: string
  artworkPath?: string
}

/** Animation phase for the temporary fullscreen track spotlight. */
export type SpotlightPhase =
  | "entering"
  | "holding"
  | "exiting"

/**
 * Fullscreen temporary focus overlay for a newly playing track.
 *
 * Enters into fullscreen with large album artwork, title, artist, and album,
 * then zooms cleanly back out into the compact music card's partitioned spot.
 */
export const TrackSpotlight = ({
  track,
  accent,
  phase,
  hasVisibleCardBefore,
  isAnimated,
  overlayHost,
  getTargetElements,
  onEnterComplete,
  onExitComplete,
  onDismiss,
}: {
  track: SpotlightTrack
  accent: string | undefined
  phase: SpotlightPhase
  hasVisibleCardBefore: boolean
  isAnimated: boolean
  overlayHost: HTMLElement
  getTargetElements: () => {
    cardElement: HTMLElement | null
    artworkElement: HTMLElement | null
    metadataElement: HTMLElement | null
  }
  onEnterComplete: () => void
  onExitComplete: () => void
  onDismiss: () => void
}) => {
  const surfaceReference = useRef<HTMLDivElement>(null)
  const artworkReference = useRef<HTMLDivElement>(null)
  const metadataReference = useRef<HTMLDivElement>(null)
  const onEnterCompleteReference = useRef(onEnterComplete)
  onEnterCompleteReference.current = onEnterComplete
  const onExitCompleteReference = useRef(onExitComplete)
  onExitCompleteReference.current = onExitComplete
  const onDismissReference = useRef(onDismiss)
  onDismissReference.current = onDismiss
  const getTargetElementsReference = useRef(
    getTargetElements,
  )
  getTargetElementsReference.current = getTargetElements
  const [failedArtwork, setFailedArtwork] =
    useState<string>()
  const artwork = safeMediaUrl(track.artworkPath)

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
    const artworkFrame = artworkReference.current
    const metadata = metadataReference.current
    if (!surface) {
      return undefined
    }
    if (!isAnimated) {
      if (phase === "entering") {
        onEnterCompleteReference.current()
      } else {
        onExitCompleteReference.current()
      }
      return undefined
    }

    const targets = getTargetElementsReference.current()
    const hostBounds = overlayHost.getBoundingClientRect()
    const targetCardBounds =
      targets.cardElement?.getBoundingClientRect()
    const targetArtworkBounds =
      targets.artworkElement?.getBoundingClientRect()
    const targetMetadataBounds =
      targets.metadataElement?.getBoundingClientRect()
    const spotlightArtworkBounds =
      artworkFrame?.getBoundingClientRect()
    const spotlightMetadataBounds =
      metadata?.getBoundingClientRect()
    const clipInset = targetCardBounds
      ? computeSpotlightClipInset({
          hostBounds,
          targetBounds: targetCardBounds,
        })
      : undefined
    const artworkTransform =
      spotlightArtworkBounds && targetArtworkBounds
        ? computeArtworkFlipTransform({
            sourceBounds: spotlightArtworkBounds,
            targetBounds: targetArtworkBounds,
          })
        : undefined
    const metadataExitTransform =
      spotlightMetadataBounds &&
      targetMetadataBounds &&
      targetMetadataBounds.width > 0 &&
      targetMetadataBounds.height > 0
        ? `translate(${targetMetadataBounds.left - spotlightMetadataBounds.left}px, ${targetMetadataBounds.top - spotlightMetadataBounds.top}px) scale(0.84)`
        : "translateY(10px) scale(0.92)"

    const activeState = { isCanceled: false }
    const runningAnimations: Animation[] = (
      phase === "entering"
        ? [
            ...(hasVisibleCardBefore && clipInset
              ? [
                  surface.animate(
                    [
                      {
                        clipPath: clipInset,
                        opacity: 0.78,
                      },
                      {
                        clipPath: FULL_CLIP_INSET,
                        opacity: 1,
                      },
                    ],
                    {
                      duration: ENTER_DURATION_MILLISECONDS,
                      easing: SPOTLIGHT_EASING,
                    },
                  ),
                  artworkFrame && artworkTransform
                    ? artworkFrame.animate(
                        [
                          { transform: artworkTransform },
                          {
                            transform:
                              "translate(0px, 0px) scale(1, 1)",
                          },
                        ],
                        {
                          duration:
                            ENTER_DURATION_MILLISECONDS,
                          easing: SPOTLIGHT_EASING,
                        },
                      )
                    : undefined,
                ]
              : [
                  surface.animate(
                    [
                      {
                        transform: "scale(0.94)",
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
                ]),
            metadata
              ? metadata.animate(
                  [
                    {
                      opacity: 0,
                      transform: "translateY(14px)",
                    },
                    { opacity: 1, transform: "none" },
                  ],
                  {
                    duration: 300,
                    delay: 50,
                    easing: SPOTLIGHT_EASING,
                    fill: "backwards",
                  },
                )
              : undefined,
          ]
        : clipInset
          ? [
              // Clip-path and top-left artwork FLIP share the exact curve and
              // duration so the artwork stays inside the shrinking card frame.
              surface.animate(
                [
                  { clipPath: FULL_CLIP_INSET },
                  { clipPath: clipInset },
                ],
                {
                  duration: EXIT_DURATION_MILLISECONDS,
                  easing: SPOTLIGHT_EASING,
                  fill: "forwards",
                },
              ),
              surface.animate(
                [
                  { opacity: 1 },
                  { opacity: 1, offset: 0.76 },
                  { opacity: 0 },
                ],
                {
                  duration: EXIT_DURATION_MILLISECONDS,
                  easing: "ease-out",
                  fill: "forwards",
                },
              ),
              artworkFrame && artworkTransform
                ? artworkFrame.animate(
                    [
                      {
                        transform:
                          "translate(0px, 0px) scale(1, 1)",
                      },
                      { transform: artworkTransform },
                    ],
                    {
                      duration: EXIT_DURATION_MILLISECONDS,
                      easing: SPOTLIGHT_EASING,
                      fill: "forwards",
                    },
                  )
                : undefined,
              metadata
                ? metadata.animate(
                    [
                      { opacity: 1, transform: "none" },
                      {
                        opacity: 0,
                        transform: metadataExitTransform,
                      },
                    ],
                    {
                      duration: 280,
                      easing: SPOTLIGHT_EASING,
                      fill: "forwards",
                    },
                  )
                : undefined,
            ]
          : [
              surface.animate(
                [
                  { transform: "scale(1)", opacity: 1 },
                  { transform: "scale(0.94)", opacity: 0 },
                ],
                {
                  duration: 300,
                  easing: SPOTLIGHT_EASING,
                  fill: "forwards",
                },
              ),
            ]
    ).filter(
      (animation): animation is Animation =>
        animation !== undefined,
    )

    const complete = () => {
      if (activeState.isCanceled) {
        return
      }
      if (phase === "entering") {
        onEnterCompleteReference.current()
      } else {
        onExitCompleteReference.current()
      }
    }

    void Promise.all(
      runningAnimations.map((animation) =>
        animation.finished.catch(() => undefined),
      ),
    ).then(complete)

    return () => {
      activeState.isCanceled = true
      runningAnimations.forEach((animation) => {
        animation.cancel()
      })
    }
  }, [phase, isAnimated, hasVisibleCardBefore, overlayHost])

  return createPortal(
    <div
      ref={surfaceReference}
      class="music-track-spotlight"
      role="status"
      aria-live="polite"
      aria-label={`Now playing: ${track.title}${track.artist ? ` by ${track.artist}` : ""}`}
      data-phase={phase}
      style={
        accent ? { "--music-accent": accent } : undefined
      }
    >
      <button
        type="button"
        class="music-spotlight-dismiss"
        aria-label="Return to overview"
        onClick={onDismiss}
      />
      <div class="music-spotlight-stage">
        <div
          ref={artworkReference}
          class="music-spotlight-art-frame"
        >
          {artwork && artwork !== failedArtwork ? (
            <img
              class="music-spotlight-art"
              src={artwork}
              alt=""
              onError={() => setFailedArtwork(artwork)}
              data-castkit-media-readiness="optional"
            />
          ) : (
            <span
              class="music-spotlight-art music-spotlight-art-empty"
              aria-hidden="true"
            >
              <Icon path={ICON_PATHS.note} size="42%" />
            </span>
          )}
        </div>
        <div
          ref={metadataReference}
          class="music-spotlight-meta"
        >
          <span class="music-spotlight-eyebrow">
            Now playing
          </span>
          <h2 class="music-spotlight-title">
            {track.title}
          </h2>
          {track.artist ? (
            <p class="music-spotlight-artist">
              {track.artist}
            </p>
          ) : null}
          {track.album ? (
            <p class="music-spotlight-album">
              {track.album}
            </p>
          ) : null}
        </div>
      </div>
    </div>,
    overlayHost,
  )
}
