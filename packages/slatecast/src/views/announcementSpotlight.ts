import type { ContractData } from "@castkit/sdk/contracts"
import { createContext } from "preact"

/** One announcement entry delivered by an announcements.v1 channel. */
export type AnnouncementEntry = NonNullable<
  ContractData["announcements.v1"]["current"]
>

/** Default hold duration in seconds for temporary fullscreen announcement focus. */
export const DEFAULT_ANNOUNCEMENT_FOCUS_SECONDS = 8

/** Maximum configurable hold duration in seconds for an announcement overlay. */
export const MAX_ANNOUNCEMENT_FOCUS_SECONDS = 30

/**
 * Grace window after an announcement ends during which resuming the interrupted
 * song does not re-trigger the new-track spotlight.
 */
export const POST_ANNOUNCEMENT_GRACE_MILLISECONDS = 15_000

/** Shared state letting music track spotlights defer to active announcements. */
export type AnnouncementCoordination = {
  isAnnouncementActive: boolean
  lastAnnouncementAtMs?: number
}

/** Composition-level announcement spotlight state observed by compact music panels. */
export const AnnouncementCoordinationContext =
  createContext<AnnouncementCoordination>({
    isAnnouncementActive: false,
  })

/** Parse and clamp the panel's announcement focus duration setting. */
export const readAnnouncementFocusSeconds = (
  value: unknown,
) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    return DEFAULT_ANNOUNCEMENT_FOCUS_SECONDS
  }
  return Math.min(
    MAX_ANNOUNCEMENT_FOCUS_SECONDS,
    Math.max(0, value),
  )
}

/** Parse an optional comma-separated target filter into lowercase entries. */
export const readAnnouncementTargetFilter = (
  value: unknown,
): string[] => {
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === "string"
          ? entry.trim().toLowerCase()
          : "",
      )
      .filter(Boolean)
  }
  return []
}

/** Check whether an announcement matches an optional panel target filter. */
export const matchesAnnouncementTargetFilter = ({
  announcement,
  targets,
}: {
  announcement: AnnouncementEntry
  targets: readonly string[]
}) => {
  if (targets.length === 0) {
    return true
  }
  const candidates = [
    ...(announcement.target
      ? announcement.target
          .split(",")
          .map((entry) => entry.trim().toLowerCase())
      : []),
    ...(announcement.targets ?? []).map((entry) =>
      entry.trim().toLowerCase(),
    ),
  ].filter(Boolean)
  return candidates.some((candidate) =>
    targets.includes(candidate),
  )
}

/** Remaining milliseconds to hold an announcement based on its timestamp and settings. */
export const getAnnouncementRemainingMilliseconds = ({
  announcement,
  focusSeconds,
  now = Date.now(),
}: {
  announcement: AnnouncementEntry
  focusSeconds: number
  now?: number
}) => {
  if (focusSeconds <= 0) {
    return 0
  }
  const requestedSeconds =
    announcement.durationSeconds ?? focusSeconds
  const holdSeconds = Math.min(
    MAX_ANNOUNCEMENT_FOCUS_SECONDS,
    Math.max(0, requestedSeconds),
  )
  if (holdSeconds <= 0) {
    return 0
  }
  const elapsedMilliseconds = Math.max(
    0,
    now - announcement.atMs,
  )
  return Math.max(
    0,
    Math.round(holdSeconds * 1000 - elapsedMilliseconds),
  )
}
