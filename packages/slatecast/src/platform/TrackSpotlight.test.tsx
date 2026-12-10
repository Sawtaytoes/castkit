import { defined } from "@castkit/sdk/defined"
import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import {
  afterEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest"
import { page } from "vitest/browser"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import { pointsOverviewFixture } from "./__fixtures__/pointsOverview.ts"
import { DisplayComposition } from "./PlatformApp.tsx"
import type { DisplaySnapshot } from "./protocol.ts"
import "../styles.css"
import "./platform.css"
import "./idleDashboard.css"

afterEach(() => vi.restoreAllMocks())

const overviewSnapshot = ({
  currentIndex = 12,
  state = "playing",
  hasCurrent = true,
  isMusicActive = true,
  trackFocusSeconds = 0.25,
  repaint = "instant",
}: {
  currentIndex?: number
  state?: "playing" | "paused" | "idle" | "unavailable"
  hasCurrent?: boolean
  isMusicActive?: boolean
  trackFocusSeconds?: number
  repaint?: "instant" | "fast" | "slow"
} = {}): DisplaySnapshot => {
  const base = pointsOverviewFixture({ hasMusic: true })
  const music = buildMusicPlayer({
    nowMs: Date.now(),
    currentIndex,
    state,
  })
  return {
    ...base,
    displayProperties: { repaint, hasTouch: true },
    view: {
      ...base.view,
      panels: base.view.panels.map((panel) =>
        panel.specId === "music-player"
          ? {
              ...panel,
              settings: {
                ...panel.settings,
                trackFocusSeconds,
              },
            }
          : panel,
      ),
    },
    panelActivity: {
      ...base.panelActivity,
      music: isMusicActive,
    },
    channels: {
      ...base.channels,
      music: {
        ...defined(base.channels.music),
        data: {
          ...music,
          current: hasCurrent ? music.current : undefined,
        },
      },
    },
  }
}

const renderComposition = (snapshot: DisplaySnapshot) => (
  <main class="platform" data-device="true">
    <DisplayComposition
      snapshot={snapshot}
      isConnected
      onAction={async () => undefined}
    />
  </main>
)

test("new playing track focuses fullscreen with artwork and metadata, then zooms back into its partitioned spot", async () => {
  const original = {
    width: window.innerWidth,
    height: window.innerHeight,
  }
  onTestFinished(() =>
    page.viewport(original.width, original.height),
  )
  await page.viewport(1024, 600)
  const animateSpy = vi.spyOn(Element.prototype, "animate")
  const mounted = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        trackFocusSeconds: 0.25,
      }),
    ),
  )
  await document.fonts.ready
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()

  animateSpy.mockClear()
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        trackFocusSeconds: 0.25,
      }),
    ),
  )

  const spotlight = await waitFor(() => {
    const element =
      mounted.container.querySelector<HTMLElement>(
        ".music-track-spotlight",
      )
    expect(element).not.toBeNull()
    return defined(element)
  })

  const layoutBounds = defined(
    mounted.container.querySelector(".platform-layout"),
  ).getBoundingClientRect()
  const spotlightBounds = spotlight.getBoundingClientRect()
  expect(spotlightBounds.width).toBeCloseTo(
    layoutBounds.width,
    0,
  )
  expect(spotlightBounds.height).toBeCloseTo(
    layoutBounds.height,
    0,
  )
  expect(
    spotlight.querySelector(".music-spotlight-title")
      ?.textContent,
  ).toBe("Echo Park")
  expect(
    spotlight.querySelector(".music-spotlight-artist")
      ?.textContent,
  ).toBe("Ada Marlow")
  expect(
    spotlight.querySelector(".music-spotlight-album")
      ?.textContent,
  ).toBe("Sample Sessions")
  expect(
    spotlight.querySelector("img.music-spotlight-art"),
  ).not.toBeNull()

  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".music-track-spotlight",
        ),
      ).toBeNull(),
    { timeout: 3000 },
  )

  const allFrames = animateSpy.mock.calls.flatMap(
    ([frames]) => (Array.isArray(frames) ? frames : []),
  )
  expect(
    allFrames.some((frame) =>
      String(frame.clipPath ?? "").startsWith("inset("),
    ),
  ).toBe(true)
  expect(
    allFrames.some((frame) =>
      String(frame.transform ?? "").startsWith(
        "translate(",
      ),
    ),
  ).toBe(true)
})

test("starting playback from idle in an active-only overview triggers temporary focus and settles in the new slot", async () => {
  const original = {
    width: window.innerWidth,
    height: window.innerHeight,
  }
  onTestFinished(() =>
    page.viewport(original.width, original.height),
  )
  await page.viewport(1024, 600)
  const mounted = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        state: "idle",
        hasCurrent: false,
        isMusicActive: false,
        trackFocusSeconds: 0.2,
      }),
    ),
  )
  expect(
    mounted.container.querySelector(
      "[data-spec='music-player']",
    ),
  ).toBeNull()

  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        state: "playing",
        hasCurrent: true,
        isMusicActive: true,
        trackFocusSeconds: 0.2,
      }),
    ),
  )

  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".music-track-spotlight",
      ),
    ).not.toBeNull(),
  )
  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".music-track-spotlight",
        ),
      ).toBeNull(),
    { timeout: 3000 },
  )
  expect(
    mounted.container.querySelector(
      "[data-spec='music-player']",
    ),
  ).toBeVisible()
})

test("pausing and resuming the same track does not trigger spotlight, while clicking dismisses an active one", async () => {
  const mounted = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        state: "playing",
        trackFocusSeconds: 5,
      }),
    ),
  )
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        state: "paused",
        trackFocusSeconds: 5,
      }),
    ),
  )
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        state: "playing",
        trackFocusSeconds: 5,
      }),
    ),
  )
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()

  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        state: "playing",
        trackFocusSeconds: 5,
      }),
    ),
  )
  const dismiss = await screen.findByRole("button", {
    name: "Return to overview",
  })
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 14,
        state: "playing",
        trackFocusSeconds: 5,
      }),
    ),
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".music-spotlight-title",
      )?.textContent,
    ).toBe("Static Bloom"),
  )
  await userEvent.click(dismiss)
  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".music-track-spotlight",
        ),
      ).toBeNull(),
    { timeout: 3000 },
  )
})

test("trackFocusSeconds 0 and non-instant repaint grades never show the temporary spotlight", async () => {
  const disabled = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        trackFocusSeconds: 0,
      }),
    ),
  )
  disabled.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        trackFocusSeconds: 0,
      }),
    ),
  )
  expect(
    disabled.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()
  disabled.unmount()

  const slow = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        trackFocusSeconds: 4,
        repaint: "fast",
      }),
    ),
  )
  slow.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        trackFocusSeconds: 4,
        repaint: "fast",
      }),
    ),
  )
  expect(
    slow.container.querySelector(".music-track-spotlight"),
  ).toBeNull()
})

test("reduced motion shows and closes the spotlight without Web Animations", async () => {
  const matchMedia = window.matchMedia.bind(window)
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) => {
      const result = matchMedia(query)
      if (query === "(prefers-reduced-motion: reduce)") {
        Object.defineProperty(result, "matches", {
          value: true,
        })
      }
      return result
    },
  )
  const animateSpy = vi.spyOn(Element.prototype, "animate")
  const mounted = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        trackFocusSeconds: 0.2,
      }),
    ),
  )
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        trackFocusSeconds: 0.2,
      }),
    ),
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".music-track-spotlight",
      ),
    ).not.toBeNull(),
  )
  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".music-track-spotlight",
        ),
      ).toBeNull(),
    { timeout: 2000 },
  )
  expect(animateSpy).not.toHaveBeenCalled()
})

test("open detail navigation suppresses temporary track focus", async () => {
  const original = {
    width: window.innerWidth,
    height: window.innerHeight,
  }
  onTestFinished(() =>
    page.viewport(original.width, original.height),
  )
  await page.viewport(1024, 600)
  const mounted = render(
    renderComposition(
      overviewSnapshot({
        currentIndex: 12,
        trackFocusSeconds: 4,
      }),
    ),
  )
  await userEvent.click(
    await screen.findByRole("button", {
      name: "View Robin's tasks today",
    }),
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        "[data-navigation-focus]",
      ),
    ).not.toBeNull(),
  )
  mounted.rerender(
    renderComposition(
      overviewSnapshot({
        currentIndex: 13,
        trackFocusSeconds: 4,
      }),
    ),
  )
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()
})

test("idle dashboard respects trackFocusSeconds and dismisses on Escape", async () => {
  const original = {
    width: window.innerWidth,
    height: window.innerHeight,
  }
  onTestFinished(() =>
    page.viewport(original.width, original.height),
  )
  await page.viewport(1024, 600)
  const buildIdleSnapshot = (
    currentIndex: number,
    trackFocusSeconds: number,
  ): DisplaySnapshot => {
    const base = overviewSnapshot({ currentIndex })
    return {
      ...base,
      view: {
        ...base.view,
        layout: "single",
        isActiveOnly: false,
        panels: [
          {
            id: "room",
            specId: "idle-dashboard",
            bindings: {
              data: "agenda",
              points: "points",
              music: "music",
            },
            settings: {
              hour12: true,
              timeZone: "America/Chicago",
              trackFocusSeconds,
            },
          },
        ],
      },
      panelActivity: { room: true },
      channels: {
        ...base.channels,
        agenda: {
          id: "agenda",
          type: "agenda.v1",
          status: "ready",
          data: { events: [] },
        },
      },
    }
  }
  const disabled = render(
    renderComposition(buildIdleSnapshot(12, 0)),
  )
  await document.fonts.ready
  await screen.findByRole("button", {
    name: "Open full music player and queue",
  })
  disabled.rerender(
    renderComposition(buildIdleSnapshot(13, 0)),
  )
  expect(
    disabled.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()
  disabled.unmount()

  const enabled = render(
    renderComposition(buildIdleSnapshot(12, 5)),
  )
  await screen.findByRole("button", {
    name: "Open full music player and queue",
  })
  enabled.rerender(
    renderComposition(buildIdleSnapshot(13, 5)),
  )
  await waitFor(() =>
    expect(
      enabled.container.querySelector(
        ".music-track-spotlight",
      ),
    ).not.toBeNull(),
  )
  await userEvent.keyboard("{Escape}")
  await waitFor(
    () =>
      expect(
        enabled.container.querySelector(
          ".music-track-spotlight",
        ),
      ).toBeNull(),
    { timeout: 3000 },
  )
})
