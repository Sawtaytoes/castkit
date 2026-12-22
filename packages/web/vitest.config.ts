import { createVitestConfig } from "@charcuterie/vitest-config"

export default createVitestConfig({
  test: {
    browser: { enabled: false },
    globals: false,
    name: "web",
    // Node-only: these cover the story catalog's coverage guarantees and the
    // panel/palette wiring. The rasterizer and dither preview need a real
    // canvas and are deliberately not unit-tested — the Storybook build is
    // their CI signal.
    include: ["src/**/*.test.ts"],
  },
})
