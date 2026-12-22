import { createVitestConfig } from "@charcuterie/vitest-config"

export default createVitestConfig({
  test: {
    // The root run shares the runner with `slatecast`'s four browser windows,
    // and two plugin tests that take 75–290 ms alone timed out at the node
    // default 5 s beside them. A project listed in the root config does not
    // inherit the root's CI budget, so it adopts the shared factory itself.
    browser: { enabled: false },
    globals: false,
    name: "server",
    include: ["src/**/*.test.ts"],
  },
})
