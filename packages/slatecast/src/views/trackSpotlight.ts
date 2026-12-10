import { createContext } from "preact"
import { POST_ANNOUNCEMENT_GRACE_MILLISECONDS } from "./announcementSpotlight.ts"
import type { MusicPlayerData } from "./musicPlayerModel.ts"

/** Default hold duration in seconds for temporary fullscreen track focus. */
export const DEFAULT_TRACK_FOCUS_SECONDS = 4

/** Maximum configurable hold duration in seconds for track focus. */
export const MAX_TRACK_FOCUS_SECONDS = 30

/** Stored playback baseline so remounting panels in active-only views detect new tracks. */
export type TrackPlaybackObservation = {
  hasInitialized: boolean
  lastPlayedTrackKey?: string
  lastAnnouncedAtMs?: number
}

/** Shared per-channel baseline map owned by the surrounding composition. */
export const TrackObservationContext = createContext<
  Map<string, TrackPlaybackObservation> | undefined
>(undefined)

/** Parse and clamp the panel's temporary track focus duration setting. */
export const readTrackFocusSeconds = (value: unknown) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    return DEFAULT_TRACK_FOCUS_SECONDS
  }
  return Math.min(
    MAX_TRACK_FOCUS_SECONDS,
    Math.max(0, value),
  )
}

/** Build a stable key identifying the currently playing queue item on a player. */
export const getTrackSpotlightKey = (
  data: MusicPlayerData | null | undefined,
) => {
  const current = data?.current
  if (!current) {
    return undefined
  }
  const playerId = data?.player?.id ?? ""
  const itemKey =
    current.queueItemId ||
    `${current.title}:${current.artist}:${current.album ?? ""}`
  return `${playerId}:${itemKey}`
}

/**
 * Advance the playback baseline and report whether a newly playing track should
 * trigger temporary fullscreen focus.
 *
 * Initial ready snapshots establish a baseline without interrupting the view.
 * Pausing and resuming the same track keeps the baseline; stopping or going
 * idle clears it so the next song that starts playing gets focus, except while
 * an announcement is speaking or within its short post-announcement resume grace
 * window so resuming the interrupted song does not re-trigger track focus.
 */
export const observeTrackPlayback = ({
  previous,
  data,
  isChannelReady,
  isAnnouncementActive = false,
  lastAnnouncementAtMs,
  nowMs = Date.now(),
}: {
  previous: TrackPlaybackObservation
  data: MusicPlayerData | null | undefined
  isChannelReady: boolean
  isAnnouncementActive?: boolean
  lastAnnouncementAtMs?: number
  nowMs?: number
}) => {
  if (!isChannelReady) {
    return { next: previous, isNewPlayingTrack: false }
  }
  const state = data?.player?.state
  const trackKey = getTrackSpotlightKey(data)
  const isAnnouncing = Boolean(
    isAnnouncementActive || data?.player?.isAnnouncing,
  )
  const latestAnnouncedAtMs = isAnnouncing
    ? nowMs
    : lastAnnouncementAtMs !== undefined &&
        (previous.lastAnnouncedAtMs === undefined ||
          lastAnnouncementAtMs > previous.lastAnnouncedAtMs)
      ? lastAnnouncementAtMs
      : previous.lastAnnouncedAtMs
  if (!previous.hasInitialized) {
    return {
      next: {
        hasInitialized: true,
        lastPlayedTrackKey:
          state === "playing" && !isAnnouncing
            ? trackKey
            : undefined,
        ...(latestAnnouncedAtMs !== undefined
          ? { lastAnnouncedAtMs: latestAnnouncedAtMs }
          : {}),
      },
      isNewPlayingTrack: false,
    }
  }
  if (isAnnouncing) {
    return {
      next: {
        hasInitialized: true,
        lastPlayedTrackKey: previous.lastPlayedTrackKey,
        lastAnnouncedAtMs: latestAnnouncedAtMs,
      },
      isNewPlayingTrack: false,
    }
  }
  if (
    state === "idle" ||
    state === "unavailable" ||
    !trackKey
  ) {
    const isWithinAnnouncementGrace =
      latestAnnouncedAtMs !== undefined &&
      nowMs - latestAnnouncedAtMs <
        POST_ANNOUNCEMENT_GRACE_MILLISECONDS
    return {
      next: {
        hasInitialized: true,
        lastPlayedTrackKey: isWithinAnnouncementGrace
          ? previous.lastPlayedTrackKey
          : undefined,
        ...(latestAnnouncedAtMs !== undefined
          ? { lastAnnouncedAtMs: latestAnnouncedAtMs }
          : {}),
      },
      isNewPlayingTrack: false,
    }
  }
  if (state === "paused") {
    return {
      next: {
        ...previous,
        ...(latestAnnouncedAtMs !== undefined
          ? { lastAnnouncedAtMs: latestAnnouncedAtMs }
          : {}),
      },
      isNewPlayingTrack: false,
    }
  }
  const isNewPlayingTrack =
    trackKey !== previous.lastPlayedTrackKey
  return {
    next: {
      hasInitialized: true,
      lastPlayedTrackKey: trackKey,
      ...(latestAnnouncedAtMs !== undefined
        ? { lastAnnouncedAtMs: latestAnnouncedAtMs }
        : {}),
    },
    isNewPlayingTrack,
  }
}

/** Rectangle bounds used to align fullscreen spotlight transitions with a partitioned slot. */
export type SpotlightBounds = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

/** Compute CSS `clip-path: inset(...)` matching a target card inside the layout host. */
export const computeSpotlightClipInset = ({
  hostBounds,
  targetBounds,
  radiusPixels = 16,
}: {
  hostBounds: SpotlightBounds
  targetBounds: SpotlightBounds
  radiusPixels?: number
}) => {
  if (
    hostBounds.width <= 0 ||
    hostBounds.height <= 0 ||
    targetBounds.width <= 0 ||
    targetBounds.height <= 0
  ) {
    return undefined
  }
  const top = Math.max(0, targetBounds.top - hostBounds.top)
  const right = Math.max(
    0,
    hostBounds.right - targetBounds.right,
  )
  const bottom = Math.max(
    0,
    hostBounds.bottom - targetBounds.bottom,
  )
  const left = Math.max(
    0,
    targetBounds.left - hostBounds.left,
  )
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radiusPixels}px)`
}

/** Compute a top-left-origin FLIP transform mapping source artwork onto target artwork. */
export const computeArtworkFlipTransform = ({
  sourceBounds,
  targetBounds,
}: {
  sourceBounds: SpotlightBounds
  targetBounds: SpotlightBounds
}) => {
  if (
    sourceBounds.width <= 0 ||
    sourceBounds.height <= 0 ||
    targetBounds.width <= 0 ||
    targetBounds.height <= 0
  ) {
    return undefined
  }
  const deltaX = targetBounds.left - sourceBounds.left
  const deltaY = targetBounds.top - sourceBounds.top
  const scaleX = targetBounds.width / sourceBounds.width
  const scaleY = targetBounds.height / sourceBounds.height
  return `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})`
}
