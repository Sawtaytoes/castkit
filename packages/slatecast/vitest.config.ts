import { createVitestConfig } from "@charcuterie/vitest-config"
import preact from "@preact/preset-vite"

// Real Chromium, not jsdom: SeekBar divides by getBoundingClientRect()
// width and calls setPointerCapture, and accentColor reads canvas pixels
// via getImageData — all three are dead ends under jsdom. Mirrors
// mux-magic's locked "packages/web runs in real Chromium" decision.
//
// The shared factory supplies Playwright Chromium, headless mode, the
// fleet's four windows (`slatecast-narrow`, `-tall`, `-wide`, `-ultrawide`),
// CI-aware timeouts, and `import.meta.env.CHARCUTERIE_CI` for setup.
// A test that sizes the page to a PANEL with `page.viewport()` is asserting
// on that panel's own canvas, which is window-independent; the four windows
// are the browser around it.
export default createVitestConfig({
  plugins: [preact()],
  test: {
    name: "slatecast",
    globals: false,
    // .tsx too — the sibling node projects only glob .ts because they have
    // no components.
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
  },
  // Pre-declare every browser-mode test dep so Vite optimizes them all at
  // startup. Without this, Vite discovers deps as tests run, kicks off a
  // re-optimization and reloads the page mid-test. The race hides behind a
  // warm node_modules/.vite cache locally and reproduces on every cold CI
  // run. Same fix, same reasoning as mux-magic's web project.
  optimizeDeps: {
    include: [
      "@charcuterie/logic/charts/preact",
      "@charcuterie/logic/core",
      "@charcuterie/logic/preact",
      "@charcuterie/logic/signals",
      "@charcuterie/tokens",
      "@charcuterie/vitest-config/testingLibrarySetup.js",
      "@charcuterie/vitest-config/viewports.js",
      "@preact/signals",
      "@testing-library/jest-dom/vitest",
      "@testing-library/preact",
      "@testing-library/user-event",
      "expect-type",
      "hls.js",
      // Only the subpaths — the bare "msw" entry is a node/browser
      // conditional export and esbuild refuses to pre-bundle it.
      "msw/browser",
      "msw/core/ws",
      "preact",
      "preact/compat",
      "preact/debug",
      "preact/devtools",
      "preact/hooks",
      "preact/jsx-dev-runtime",
      "preact/jsx-runtime",
      "zod",
    ],
  },
})
