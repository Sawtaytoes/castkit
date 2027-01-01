/** How long a display stays with a person after a touch. */
export const TOUCH_HOLD_SECONDS = 30

/**
 * Which displays somebody uses at this moment. A game shows for hours, so a
 * person must be able to look at something else in between: a view that is
 * held keeps its display, and the game comes back after it.
 *
 * Nothing here is saved. After a restart nobody holds a display.
 */
export const createViewHolds = ({
  onChanged,
}: {
  onChanged: () => void
}) => {
  const switchedOn = new Set<string>()
  const timers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >()
  const isHeld = (deviceId: string) =>
    switchedOn.has(deviceId) || timers.has(deviceId)
  /** Runs `change`, and tells the platform when the answer is another one. */
  const update = ({
    deviceId,
    change,
  }: {
    deviceId: string
    change: () => void
  }) => {
    const isPreviouslyHeld = isHeld(deviceId)
    change()
    if (isHeld(deviceId) !== isPreviouslyHeld) onChanged()
  }
  const clearTimer = (deviceId: string) => {
    clearTimeout(timers.get(deviceId))
    timers.delete(deviceId)
  }
  const release = (deviceId: string) =>
    update({
      deviceId,
      change: () => clearTimer(deviceId),
    })
  return {
    isHeld,
    /** A person used the display. Each touch starts the time again. */
    touch: (deviceId: string) =>
      update({
        deviceId,
        change: () => {
          clearTimer(deviceId)
          const timer = setTimeout(
            () => release(deviceId),
            TOUCH_HOLD_SECONDS * 1000,
          )
          timer.unref()
          timers.set(deviceId, timer)
        },
      }),
    /** The person gave the display back before the time was over. */
    release,
    /** The display's own "View hold" switch. */
    setSwitch: ({
      deviceId,
      isOn,
    }: {
      deviceId: string
      isOn: boolean
    }) =>
      update({
        deviceId,
        change: () => {
          if (isOn) switchedOn.add(deviceId)
          else switchedOn.delete(deviceId)
        },
      }),
    dispose: () => {
      timers.forEach((timer) => {
        clearTimeout(timer)
      })
      timers.clear()
      switchedOn.clear()
    },
  }
}
