/**
 * WHEN CASTKIT MAY RESTART INTO A DOWNLOADED UPDATE.
 *
 * CastKit runs in the notification area for weeks, so an update
 * that waited for the next start could wait that long. It restarts
 * itself instead, but only when nobody is using the computer: a
 * restart closes every CastKit window for a few seconds, and a
 * window that comes back can take the focus from whatever the
 * person is doing.
 *
 * - **No keyboard or mouse input for 15 minutes**, or the session is
 *   locked.
 * - **While this computer's audio is being sent (VBAN), wait 3
 *   hours instead.** A film plays for a long time with no input,
 *   and the restart would stop its sound for a few seconds. A
 *   locked session counts as idle here too only after the longer
 *   wait, because music can keep playing behind the lock screen.
 * - **While this computer plays Music Assistant's audio, never.**
 *   Here CastKit knows when the music stops, so it needs no guess:
 *   music can play all day with no input at this computer.
 */

export const IDLE_SECONDS_BEFORE_RESTART = 15 * 60

export const IDLE_SECONDS_BEFORE_RESTART_WHILE_SENDING_AUDIO =
  3 * 60 * 60

export const getIsReadyToRestartForUpdate = ({
  idleSeconds,
  isLocked,
  isSendingPcAudio,
  isPlayingMusic,
}: {
  /** `powerMonitor.getSystemIdleTime()`. */
  idleSeconds: number
  /**
   * The session is locked, from `powerMonitor`'s `lock-screen` and
   * `unlock-screen` events. A running screen saver does not count.
   */
  isLocked: boolean
  isSendingPcAudio: boolean
  isPlayingMusic: boolean
}): boolean =>
  !isPlayingMusic &&
  (isSendingPcAudio
    ? idleSeconds >=
      IDLE_SECONDS_BEFORE_RESTART_WHILE_SENDING_AUDIO
    : isLocked ||
      idleSeconds >= IDLE_SECONDS_BEFORE_RESTART)
