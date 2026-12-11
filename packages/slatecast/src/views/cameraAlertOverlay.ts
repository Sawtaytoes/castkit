import type { ContractData } from "@castkit/sdk/contracts"

/** Trigger payload published on a camera-alert.v1 channel. */
export type CameraAlertTrigger =
  ContractData["camera-alert.v1"]

/** Default hold duration in seconds when an alert omits durationSeconds and expiresAtMs. */
export const DEFAULT_CAMERA_ALERT_SECONDS = 30

/** Maximum allowed camera alert overlay hold duration in seconds. */
export const MAX_CAMERA_ALERT_SECONDS = 300

/** Build a stable key identifying one camera alert trigger instance. */
export const getCameraAlertKey = (
  alert: CameraAlertTrigger,
) =>
  alert.id
    ? alert.atMs !== undefined
      ? `${alert.id}:${alert.atMs}`
      : alert.id
    : `${alert.atMs ?? 0}:${alert.reason ?? ""}:${alert.label ?? ""}`

/** Remaining milliseconds to hold an active camera alert overlay. */
export const getCameraAlertRemainingMilliseconds = ({
  alert,
  now = Date.now(),
}: {
  alert: CameraAlertTrigger | null | undefined
  now?: number
}) => {
  if (!alert?.isActive) {
    return 0
  }
  const maxMilliseconds = MAX_CAMERA_ALERT_SECONDS * 1000
  if (alert.expiresAtMs !== undefined) {
    return Math.max(
      0,
      Math.min(
        maxMilliseconds,
        Math.round(alert.expiresAtMs - now),
      ),
    )
  }
  const holdSeconds = Math.min(
    MAX_CAMERA_ALERT_SECONDS,
    Math.max(
      0,
      alert.durationSeconds ?? DEFAULT_CAMERA_ALERT_SECONDS,
    ),
  )
  if (holdSeconds <= 0) {
    return 0
  }
  if (alert.atMs === undefined) {
    return Math.round(holdSeconds * 1000)
  }
  const elapsedMilliseconds = Math.max(0, now - alert.atMs)
  return Math.max(
    0,
    Math.round(holdSeconds * 1000 - elapsedMilliseconds),
  )
}
