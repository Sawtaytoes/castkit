import type { ContractData } from "./contracts.ts"

/** A scoreboard with a game that has not reached its end time. */
export type ActiveScoreboard = Extract<
  ContractData["scoreboard.v1"],
  { isActive: true }
>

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
