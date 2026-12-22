import { createVitestConfig } from "@charcuterie/vitest-config"

export default createVitestConfig({
  test: {
    // Each project owns its budget; root CI timeouts do not propagate here.
    browser: { enabled: false },
    globals: false,
    name: "render",
    include: ["src/**/*.test.ts"],
  },
})
