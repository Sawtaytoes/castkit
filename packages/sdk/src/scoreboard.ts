import type { ContractData } from "./contracts.ts"

/** A scoreboard with a game that has not reached its end time. */
export type ActiveScoreboard = Extract<
  ContractData["scoreboard.v1"],
  { isActive: true }
>

/**
 * No message shows for longer than this after it came. A producer whose clock
 * is ahead sends an end time that is too late, and a display whose clock is
 * behind never reaches a right one.
 */
export const SCOREBOARD_LIFETIME_MS = 15 * 60_000

/** The end time of a message that came at `receivedAtMs`. */
export const getScoreboardEndMs = ({
  expiresAtMs,
  receivedAtMs,
}: {
  expiresAtMs: number
  receivedAtMs: number
}) =>
  Math.min(
    expiresAtMs,
    receivedAtMs + SCOREBOARD_LIFETIME_MS,
  )

/**
 * The game a scoreboard may show at `now`, or `undefined`. The server and the
 * client both ask here, so a display never leaves a score that the view still
 * draws, and a producer that stopped cannot hold a display.
 */
export const getActiveScoreboard = ({
  data,
  now,
}: {
  data: ContractData["scoreboard.v1"] | null | undefined
  now: number
}): ActiveScoreboard | undefined =>
  data?.isActive && data.expiresAtMs > now
    ? data
    : undefined
