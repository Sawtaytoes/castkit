import type { ComponentProps } from "preact"
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import { CompositionNavigation } from "../platform/CompositionNavigation.ts"
import { useCompositionVisibility } from "../platform/CompositionVisibility.ts"
import { useDisplayProperties } from "../platform/displayProperties.ts"
import { safeMediaUrl } from "../platform/protocol.ts"
import { AnnouncementCoordinationContext } from "./announcementSpotlight.ts"
import {
  countVisibleQueueColumns,
  getCompactMusicLayout,
} from "./compactMusicLayout.ts"
import {
  MusicPlayer,
  PlayerChip,
  SeekBar,
  Transport,
  useNowMs,
  Volume,
} from "./MusicPlayer.tsx"
import {
  readLivePositionSeconds,
  splitQueue,
} from "./musicPlayerModel.ts"
import {
  type SpotlightPhase,
  type SpotlightTrack,
  TrackSpotlight,
} from "./TrackSpotlight.tsx"
import {
  DEFAULT_TRACK_FOCUS_SECONDS,
  getTrackSpotlightKey,
  observeTrackPlayback,
  readTrackFocusSeconds,
  TrackObservationContext,
  type TrackPlaybackObservation,
} from "./trackSpotlight.ts"
import { useTrackAccent } from "./useTrackAccent.ts"
import "./compactMusicPlayer.css"

/** A small music card; opening it gives the full player first claim on the composition. */
export const CompactMusicPlayer = ({
  data,
  isControlEnabled,
  onAction,
  isExpanded: isControlledExpanded,
  onExpandedChange,
  sourceNotice,
  trackFocusSeconds = DEFAULT_TRACK_FOCUS_SECONDS,
  observationKey,
  isSourceReady = true,
  onAccentChange,
  ...playerOptions
}: ComponentProps<typeof MusicPlayer> & {
  isExpanded?: boolean
  onExpandedChange?: (isExpanded: boolean) => void
  onAccentChange?: (accent: string | undefined) => void
  sourceNotice?: string
  trackFocusSeconds?: number
  observationKey?: string
  isSourceReady?: boolean
}) => {
  const navigation = useContext(CompositionNavigation)
  const observationStore = useContext(
    TrackObservationContext,
  )
  const { isAnnouncementActive, lastAnnouncementAtMs } =
    useContext(AnnouncementCoordinationContext)
  const isVisible = useCompositionVisibility()
  const { isInteractive, repaint } = useDisplayProperties()
  const focusSeconds = readTrackFocusSeconds(
    trackFocusSeconds,
  )
  const [isInternallyExpanded, setExpanded] =
    useState(false)
  const isExpanded =
    isControlledExpanded ?? isInternallyExpanded
  const [fit, setFit] = useState(() =>
    getCompactMusicLayout({ width: 0, height: 0 }),
  )
  const element = useRef<HTMLElement>(null)
  const [overlayHost, setOverlayHost] = useState<
    HTMLElement | undefined
  >()
  const localObservation = useRef<TrackPlaybackObservation>(
    { hasInitialized: false },
  )
  const hasMeasuredVisibleCard = useRef(false)
  const [spotlight, setSpotlight] = useState<
    | {
        track: SpotlightTrack
        phase: SpotlightPhase
        hasVisibleCardBefore: boolean
      }
    | undefined
  >()
  const release = useRef(navigation?.release)
  release.current = navigation?.release
  const expandedAtUnmount = useRef(isExpanded)
  expandedAtUnmount.current = isExpanded
  const isNavigationOwner = useRef(
    isControlledExpanded === undefined,
  )
  isNavigationOwner.current =
    isControlledExpanded === undefined
  const selectExpanded = (isOpen: boolean) => {
    const update = () => {
      setExpanded(isOpen)
      onExpandedChange?.(isOpen)
    }
    if (navigation && isNavigationOwner.current)
      navigation.navigate(update, isOpen)
    else update()
  }
  useLayoutEffect(
    () => () => {
      if (
        isNavigationOwner.current &&
        expandedAtUnmount.current
      )
        release.current?.()
    },
    [],
  )
  useLayoutEffect(() => {
    if (
      isExpanded &&
      (!isVisible ||
        (isNavigationOwner.current &&
          navigation?.isDetailFocused === false))
    ) {
      setExpanded(false)
      onExpandedChange?.(false)
    }
    if (
      !isVisible &&
      isExpanded &&
      isNavigationOwner.current
    )
      release.current?.()
  }, [isVisible, navigation?.isDetailFocused, isExpanded])
  useLayoutEffect(() => {
    const container = element.current
    if (!container || !isVisible || isExpanded) return
    const measure = () => {
      const style = getComputedStyle(container)
      const next = getCompactMusicLayout({
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
      })
      setFit((previous) =>
        JSON.stringify(previous) === JSON.stringify(next)
          ? previous
          : next,
      )
    }
    measure()
    const pending = { frame: 0 }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pending.frame)
      pending.frame = requestAnimationFrame(measure)
    })
    observer.observe(container)
    return () => {
      cancelAnimationFrame(pending.frame)
      observer.disconnect()
    }
  }, [isVisible, isExpanded])
  useLayoutEffect(() => {
    setOverlayHost(
      element.current?.closest<HTMLElement>(
        ".platform-layout",
      ) ?? undefined,
    )
  }, [isExpanded])
  useEffect(() => {
    if (!isVisible) {
      localObservation.current = { hasInitialized: false }
      hasMeasuredVisibleCard.current = false
      setSpotlight(undefined)
      return
    }
    const previous =
      observationStore && observationKey
        ? (observationStore.get(observationKey) ?? {
            hasInitialized: false,
          })
        : localObservation.current
    const { next, isNewPlayingTrack } =
      observeTrackPlayback({
        previous,
        data,
        isChannelReady: isSourceReady,
        isAnnouncementActive,
        lastAnnouncementAtMs,
      })
    localObservation.current = next
    if (observationStore && observationKey) {
      observationStore.set(observationKey, next)
    }
    const container = element.current
    const targetCard =
      container?.closest<HTMLElement>(
        ".platform-panel[data-spec='music-player'], .idle-dashboard-music",
      ) ?? container
    const targetBounds = targetCard?.getBoundingClientRect()
    const isCardLaidOut = Boolean(
      targetBounds &&
        targetBounds.width > 0 &&
        targetBounds.height > 0,
    )
    const hasVisibleCardBefore =
      hasMeasuredVisibleCard.current
    hasMeasuredVisibleCard.current = isCardLaidOut
    const current = data?.current
    const trackKey = getTrackSpotlightKey(data)
    const isSpotlightEligible =
      repaint === "instant" &&
      focusSeconds > 0 &&
      !isExpanded &&
      !navigation?.hasActiveDetailFocus &&
      !isAnnouncementActive &&
      !data?.player?.isAnnouncing &&
      data?.player?.state === "playing" &&
      Boolean(current) &&
      Boolean(trackKey) &&
      isCardLaidOut &&
      Boolean(
        overlayHost ??
          container?.closest<HTMLElement>(
            ".platform-layout",
          ),
      )
    if (
      !isNewPlayingTrack ||
      !isSpotlightEligible ||
      !current ||
      !trackKey
    ) {
      return
    }
    const nextTrack: SpotlightTrack = {
      key: trackKey,
      title: current.title || "Now playing",
      artist: current.artist,
      album: current.album,
      artworkPath: current.artworkPath,
    }
    setSpotlight((active) => ({
      track: nextTrack,
      phase: active ? "holding" : "entering",
      hasVisibleCardBefore,
    }))
  }, [
    data,
    isVisible,
    isSourceReady,
    isExpanded,
    navigation?.hasActiveDetailFocus,
    repaint,
    focusSeconds,
    observationKey,
    observationStore,
    overlayHost,
    isAnnouncementActive,
    lastAnnouncementAtMs,
  ])
  useEffect(() => {
    if (
      spotlight &&
      (!isVisible ||
        isExpanded ||
        navigation?.hasActiveDetailFocus ||
        isAnnouncementActive ||
        data?.player?.isAnnouncing ||
        focusSeconds <= 0 ||
        repaint !== "instant" ||
        data?.player?.state !== "playing")
    ) {
      setSpotlight(undefined)
    }
  }, [
    spotlight,
    isVisible,
    isExpanded,
    navigation?.hasActiveDetailFocus,
    isAnnouncementActive,
    data?.player?.isAnnouncing,
    focusSeconds,
    repaint,
    data?.player?.state,
  ])
  useEffect(() => {
    if (spotlight?.phase !== "holding") {
      return undefined
    }
    const timer = window.setTimeout(() => {
      setSpotlight((current) =>
        current
          ? { ...current, phase: "exiting" }
          : undefined,
      )
    }, focusSeconds * 1000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [spotlight?.phase, spotlight?.track.key, focusSeconds])
  const isSpotlightAnimated =
    repaint === "instant" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
  const getSpotlightTargets = () => {
    const container = element.current
    const cardElement =
      container?.closest<HTMLElement>(
        ".platform-panel[data-spec='music-player'], .idle-dashboard-music",
      ) ?? container
    const artworkElement =
      container?.querySelector<HTMLElement>(
        ".compact-music-open img, .compact-music-art",
      ) ?? null
    const metadataElement =
      container?.querySelector<HTMLElement>(
        ".compact-music-meta",
      ) ?? null
    return { cardElement, artworkElement, metadataElement }
  }
  const accent = useTrackAccent({
    trackKey: data?.current?.queueItemId ?? "",
    artworkPath: data?.current?.artworkPath,
  })
  const onAccentChangeReference = useRef(onAccentChange)
  onAccentChangeReference.current = onAccentChange
  useLayoutEffect(() => {
    onAccentChangeReference.current?.(
      isExpanded ? undefined : accent,
    )
  }, [accent, isExpanded])
  useLayoutEffect(
    () => () => {
      onAccentChangeReference.current?.(undefined)
    },
    [],
  )
  const artwork = safeMediaUrl(data?.current?.artworkPath)
  const [failedArtwork, setFailedArtwork] =
    useState<string>()
  const isPlaying = data?.player?.state === "playing"
  const nowMs = useNowMs({
    isActive:
      isPlaying && fit.hasRichControls && !isExpanded,
    intervalMs: 250,
  })
  const positionSeconds = data
    ? readLivePositionSeconds({ data, nowMs })
    : 0
  const upcoming = splitQueue({
    items: data?.queue?.items ?? [],
    currentIndex: data?.queue?.currentIndex,
    playedRowCount: 0,
  }).upcoming.slice(0, fit.queueCount)
  const visibleQueueColumns = countVisibleQueueColumns({
    maxColumns: fit.queueColumns,
    rowCount: fit.queueRows,
    itemCount: upcoming.length,
  })
  if (isExpanded)
    return (
      <div class="compact-music-detail">
        <MusicPlayer
          {...playerOptions}
          backControl={
            <button
              type="button"
              class="compact-music-back"
              onClick={() => selectExpanded(false)}
            >
              <Icon
                path={ICON_PATHS.chevronLeft}
                size="20px"
              />
              Back to overview
            </button>
          }
          data={data}
          isControlEnabled={isControlEnabled}
          onAction={onAction}
        />
      </div>
    )
  return (
    <section
      ref={element}
      class="compact-music"
      aria-label="Compact music player"
      data-layout={fit.isWide ? "wide" : "stacked"}
      data-is-roomy={String(fit.isRoomy)}
      data-has-rich-controls={String(fit.hasRichControls)}
      data-has-volume-controls={String(
        fit.hasVolumeControls,
      )}
      data-has-queue={String(upcoming.length > 0)}
      style={{
        ...(accent ? { "--music-accent": accent } : {}),
        "--compact-primary-width": `${fit.primaryWidth}px`,
        "--compact-art-size": `${fit.artworkSize}px`,
        "--compact-queue-columns": visibleQueueColumns,
        "--compact-queue-rows": fit.queueRows,
        "--compact-row-height": `${fit.queueRowHeight}px`,
      }}
    >
      <div class="compact-music-primary">
        {fit.hasRichControls && data ? (
          <>
            <button
              type="button"
              class="compact-music-open compact-music-art-open"
              aria-label="Open full music player and queue"
              disabled={!isInteractive}
              onClick={() => selectExpanded(true)}
            >
              {artwork && artwork !== failedArtwork ? (
                <img
                  src={artwork}
                  alt=""
                  onError={() => setFailedArtwork(artwork)}
                  data-castkit-media-readiness="optional"
                />
              ) : (
                <span class="compact-music-art">
                  <Icon path={ICON_PATHS.note} size="40%" />
                </span>
              )}
            </button>
            <div class="compact-music-rich-main">
              <button
                type="button"
                class="compact-music-meta-button"
                aria-label={`Open full player for ${data.current?.title || "music"}`}
                disabled={!isInteractive}
                onClick={() => selectExpanded(true)}
              >
                <span class="compact-music-meta">
                  <small>
                    {sourceNotice ??
                      (isPlaying
                        ? "Now playing"
                        : data.player?.state === "paused"
                          ? "Paused"
                          : "Music")}
                  </small>
                  <strong>
                    {data.current?.title ||
                      "Nothing playing"}
                  </strong>
                  <span>
                    {data.current?.artist ||
                      data.player?.name ||
                      "Choose music in the full player"}
                  </span>
                  {data.current?.album ? (
                    <em>{data.current.album}</em>
                  ) : null}
                </span>
              </button>
              <SeekBar
                data={data}
                positionSeconds={positionSeconds}
                isControlEnabled={isControlEnabled}
                onAction={onAction}
              />
              <Transport
                data={data}
                isControlEnabled={isControlEnabled}
                onAction={onAction}
              />
              {fit.hasVolumeControls ? (
                <div class="compact-music-footer">
                  <Volume
                    data={data}
                    isControlEnabled={isControlEnabled}
                    onAction={onAction}
                  />
                  <PlayerChip
                    data={data}
                    isControlEnabled={isControlEnabled}
                    onAction={onAction}
                  />
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              class="compact-music-open"
              aria-label="Open full music player and queue"
              disabled={!isInteractive}
              onClick={() => selectExpanded(true)}
            >
              {artwork && artwork !== failedArtwork ? (
                <img
                  src={artwork}
                  alt=""
                  onError={() => setFailedArtwork(artwork)}
                  data-castkit-media-readiness="optional"
                />
              ) : (
                <span class="compact-music-art">
                  <Icon
                    path={ICON_PATHS.note}
                    size="32px"
                  />
                </span>
              )}
              <span class="compact-music-meta">
                <small>
                  {sourceNotice ??
                    (isPlaying
                      ? "Now playing"
                      : data?.player?.state === "paused"
                        ? "Paused"
                        : "Music")}
                </small>
                <strong>
                  {data?.current?.title ||
                    "Nothing playing"}
                </strong>
                <span>
                  {data?.current?.artist ||
                    data?.player?.name ||
                    "Choose music in the full player"}
                </span>
                {data?.current?.album ? (
                  <em>{data.current.album}</em>
                ) : null}
              </span>
            </button>
            <div class="compact-music-controls">
              {(
                [
                  [
                    "Previous",
                    ICON_PATHS.previous,
                    "previous",
                    !data?.queue,
                  ],
                  [
                    isPlaying ? "Pause" : "Play",
                    isPlaying
                      ? ICON_PATHS.pause
                      : ICON_PATHS.play,
                    "play_pause",
                    !data?.player,
                  ],
                  [
                    "Next",
                    ICON_PATHS.next,
                    "next",
                    !data?.queue,
                  ],
                ] as const
              ).map(
                ([label, path, action, isUnavailable]) => (
                  <button
                    key={action}
                    type="button"
                    aria-label={label}
                    disabled={
                      !isControlEnabled || isUnavailable
                    }
                    onClick={() => void onAction(action)}
                  >
                    <Icon path={path} size="20px" />
                  </button>
                ),
              )}
            </div>
          </>
        )}
      </div>
      {upcoming.length ? (
        <section
          class="compact-music-queue"
          aria-label="Upcoming music"
        >
          <h3>Up next</h3>
          <div class="compact-music-queue-grid">
            {upcoming.map((item, index) => (
              <button
                type="button"
                title={`Play ${item.title}`}
                disabled={
                  !isControlEnabled || !item.isAvailable
                }
                onClick={() =>
                  void onAction("play_item", {
                    queueItemId: item.queueItemId,
                  })
                }
                class="compact-music-row"
                key={item.queueItemId}
              >
                <span class="compact-music-row-number">
                  {index + 1}
                </span>
                <QueueArtwork path={item.artworkPath} />
                <span class="compact-music-row-meta">
                  <strong>{item.title}</strong>
                  <span>{item.artist}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {spotlight && overlayHost ? (
        <TrackSpotlight
          track={spotlight.track}
          accent={accent}
          phase={spotlight.phase}
          hasVisibleCardBefore={
            spotlight.hasVisibleCardBefore
          }
          isAnimated={isSpotlightAnimated}
          overlayHost={overlayHost}
          getTargetElements={getSpotlightTargets}
          onEnterComplete={() =>
            setSpotlight((current) =>
              current?.phase === "entering"
                ? { ...current, phase: "holding" }
                : current,
            )
          }
          onExitComplete={() => setSpotlight(undefined)}
          onDismiss={() =>
            setSpotlight((current) =>
              current
                ? current.phase === "exiting"
                  ? undefined
                  : { ...current, phase: "exiting" }
                : undefined,
            )
          }
        />
      ) : null}
    </section>
  )
}

/** Keep failed artwork local to its queue item and retain the same row geometry. */
const QueueArtwork = ({ path }: { path?: string }) => {
  const source = safeMediaUrl(path)
  const [failed, setFailed] = useState<string>()
  return source && source !== failed ? (
    <img
      class="compact-music-row-art"
      src={source}
      alt=""
      data-castkit-media-readiness="optional"
      onError={() => setFailed(source)}
    />
  ) : (
    <span class="compact-music-row-art" aria-hidden="true">
      <Icon path={ICON_PATHS.note} size="20px" />
    </span>
  )
}
