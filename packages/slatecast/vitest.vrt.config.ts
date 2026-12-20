import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"
import { chooseVrtSharedMemory } from "../../scripts/vrtSharedMemory.ts"
import baseConfig from "./vitest.config.ts"

/**
 * The visual-regression capture: `src/**\/*.vrt.tsx` only, each writing PNGs
 * into `VRT_ACTUAL_DIR` (the shared `vrt` workflow passes it absolute).
 *
 * A separate config, so `pnpm test` never writes a picture and never asserts
 * on one: these files produce shots for reg-suit to compare, and the verdict
 * is the `vrt` check, not a test failure. Run it with `pnpm vrt:capture`.
 *
 * The page's time zone and locale are pinned here rather than inherited from
 * the machine, because the platform views format with the browser's defaults.
 * The clock is pinned in each file with fake timers.
 */
const vrtActualDir = process.env.VRT_ACTUAL_DIR

if (!vrtActualDir) {
  throw new Error(
    "VRT_ACTUAL_DIR is not set. The capture writes its PNGs there.",
  )
}

// Spread, not `mergeConfig`: that CONCATENATES arrays, so `include` would
// keep the unit tests and every one of them would run here too.
export default defineConfig({
  ...baseConfig,
  test: {
    ...baseConfig.test,
    name: "slatecast-vrt",
    include: ["src/**/*.vrt.tsx"],
    provide: { vrtActualDir },
    browser: {
      ...baseConfig.test?.browser,
      // One window, deliberately: the unit config runs in all four, but
      // the capture's viewport is the baseline's, and widening it is its
      // own change with its own reviewed images.
      instances: [{ browser: "chromium" }],
      provider: playwright({
        // Chromium's shared memory in the runner's `/dev/shm` when it has
        // room, not in temp files on disk (`scripts/vrtSharedMemory.ts`).
        launchOptions: {
          ignoreDefaultArgs: await chooseVrtSharedMemory(),
        },
        contextOptions: {
          // Vitest scales its iframe to fit this outer window. Keep every
          // fixture, including the 3440 × 1440 panel, at native pixel size;
          // fractional iframe scaling makes gradient rounding depend on repaint.
          viewport: { width: 3840, height: 2160 },
          locale: "en-US",
          timezoneId: "America/Chicago",
        },
      }),
    },
  },
})

declare module "vitest" {
  export interface ProvidedContext {
    vrtActualDir: string
  }
}
