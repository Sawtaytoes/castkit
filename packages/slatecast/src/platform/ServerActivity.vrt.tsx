import { render } from "@testing-library/preact"
import { afterEach, inject, test, vi } from "vitest"
import { page } from "vitest/browser"
import { SCREENSHOT_EPOCH_MILLIS } from "../stories/freezeClockUnderAutomation.ts"
import { serverActivityFixture } from "./__fixtures__/serverActivity.ts"
import { DisplayComposition } from "./PlatformApp.tsx"
import "../styles.css"
import "./platform.css"

afterEach(() => vi.useRealTimers())

const nowMs = SCREENSHOT_EPOCH_MILLIS
/** Every pool notice is dismissed, as it is most of the time. */
const acknowledgedServerIssues = {
  "nas-primary:pool:media": 90,
}

const capture = async ({
  name,
  snapshot,
  width = 1024,
  height = 600,
  detailLabel,
}: {
  name: string
  snapshot: ReturnType<typeof serverActivityFixture>
  width?: number
  height?: number
  detailLabel?: string
}) => {
  vi.useFakeTimers({ now: nowMs, toFake: ["Date"] })
  await page.viewport(width, height)
  document.documentElement.dataset.scheme = "dark"
  const { container } = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={snapshot}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready
  await new Promise((resolve) => setTimeout(resolve, 500))
  if (detailLabel) {
    container
      .querySelector<HTMLButtonElement>(
        `[aria-label="${detailLabel}"]`,
      )
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 700))
  }
  await page.screenshot({
    element: document.body,
    path: `${inject("vrtActualDir")}/platform/server-activity-${name}.png`,
  })
}

test.each([
  ["overloaded", { acknowledgedServerIssues }],
  ["overloaded-and-full-pool", {}],
  [
    "two-printers",
    { acknowledgedServerIssues, printerCount: 2 },
  ],
  [
    "three-printers",
    { acknowledgedServerIssues, printerCount: 3 },
  ],
  [
    "three-printers-only",
    {
      isOverloaded: false,
      hasGpuWork: false,
      printerCount: 3,
    },
  ],
  [
    "full-pool-only",
    { isOverloaded: false, fullPoolPercent: 96 },
  ],
  ["gpu-work-only", { isOverloaded: false }],
] as const)("server activity: %s", async (name, options) => {
  await capture({
    name,
    snapshot: serverActivityFixture({ nowMs, ...options }),
  })
})

test.each([
  ["details", 1024, 600],
  ["details-ultrawide", 3440, 1440],
  ["details-phone", 390, 844],
] as const)("server activity: %s", async (name, width, height) => {
  await capture({
    name,
    width,
    height,
    snapshot: serverActivityFixture({
      nowMs,
      acknowledgedServerIssues,
    }),
    detailLabel: "Show Primary NAS details",
  })
})

test("server activity: printers on an ultrawide", async () => {
  await capture({
    name: "three-printers-ultrawide",
    width: 3440,
    height: 1440,
    snapshot: serverActivityFixture({
      nowMs,
      acknowledgedServerIssues,
      printerCount: 3,
    }),
  })
})
