import { afterEach, expect, test, vi } from "vitest"
import {
  createViewHolds,
  TOUCH_HOLD_SECONDS,
} from "./viewHolds.ts"

afterEach(() => vi.useRealTimers())

const createFixture = () => {
  vi.useFakeTimers()
  const onChanged = vi.fn()
  return {
    onChanged,
    holds: createViewHolds({ onChanged }),
  }
}

test("a touch holds one display for a while, and each touch starts the time again", () => {
  const { holds, onChanged } = createFixture()
  holds.touch("a")
  expect(holds.isHeld("a")).toBe(true)
  expect(holds.isHeld("b")).toBe(false)
  vi.advanceTimersByTime((TOUCH_HOLD_SECONDS - 1) * 1000)
  holds.touch("a")
  vi.advanceTimersByTime((TOUCH_HOLD_SECONDS - 1) * 1000)
  expect(holds.isHeld("a")).toBe(true)
  expect(onChanged).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1000)
  expect(holds.isHeld("a")).toBe(false)
  expect(onChanged).toHaveBeenCalledTimes(2)
  holds.dispose()
})

test("a person can give the display back at once", () => {
  const { holds, onChanged } = createFixture()
  holds.touch("a")
  holds.release("a")
  expect(holds.isHeld("a")).toBe(false)
  expect(onChanged).toHaveBeenCalledTimes(2)
  // The cancelled time does not report a second end.
  vi.advanceTimersByTime(TOUCH_HOLD_SECONDS * 1000)
  expect(onChanged).toHaveBeenCalledTimes(2)
  holds.dispose()
})

test("the switch holds the display without an end, also after a touch", () => {
  const { holds, onChanged } = createFixture()
  holds.setSwitch({ deviceId: "a", isOn: true })
  holds.touch("a")
  vi.advanceTimersByTime(TOUCH_HOLD_SECONDS * 2000)
  expect(holds.isHeld("a")).toBe(true)
  expect(onChanged).toHaveBeenCalledTimes(1)
  holds.setSwitch({ deviceId: "a", isOn: false })
  expect(holds.isHeld("a")).toBe(false)
  expect(onChanged).toHaveBeenCalledTimes(2)
  holds.dispose()
})
