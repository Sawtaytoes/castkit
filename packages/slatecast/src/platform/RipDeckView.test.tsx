import type { ContractData } from "@castkit/sdk/contracts"
import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { expect, test, vi } from "vitest"
import { cdp, page } from "vitest/browser"
import "../styles.css"
import "./platform.css"
import { defined } from "@castkit/sdk/defined"
import { buildDeviceProfile } from "../__fixtures__/buildSnapshot.ts"
import { DeviceViewNavigation } from "../DeviceViewNavigation.tsx"
import { device, sendCommand } from "../state.ts"
import { cancelViewSwipe } from "../viewSwipe.ts"
import { compositionFixture } from "./fixtures.ts"
import { RipDeckView } from "./RipDeckView.tsx"

vi.mock("../state.ts", { spy: true })

test("three rips retain their posters when every complete card fits", async () => {
  /*
   * The viewport IS the panel. Slatecast sizes its type in `vw`, so a
   * 480x280 box inside a 1920px window lays out with a 1920px panel's type
   * and no longer fits three posters — the window, not the panel, would be
   * the answer.
   */
  await page.viewport(480, 280)
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const data = {
    ...original,
    bays: Array.from({ length: 3 }, (_unused, index) => ({
      ...original.bays[0],
      id: `bay-${index}`,
      name: `Bay ${index + 1}`,
      title: `Movie ${index + 1}`,
      posterUrl: "/sample-poster.svg",
    })),
  }
  render(
    <main
      class="platform"
      style={{ inlineSize: "480px", blockSize: "280px" }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <RipDeckView
          data={data}
          settings={{ presentation: "posters" }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  await waitFor(() =>
    expect(screen.getAllByRole("img")).toHaveLength(3),
  )
  expect(screen.queryByText(/more active rip/)).toBeNull()
  expect(screen.getByText("Movie 3")).toBeVisible()
})

test("dense poster requests keep all jobs and hide artwork instead", async () => {
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const data = {
    ...original,
    bays: Array.from({ length: 9 }, (_unused, index) => ({
      ...defined(original.bays[0]),
      id: `bay-${index}`,
      name: `Bay ${index + 1}`,
      title: `Movie ${index + 1}`,
      posterUrl: "/sample-poster.svg",
    })),
  }
  render(
    <main
      class="platform"
      style={{ inlineSize: "480px", blockSize: "320px" }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <RipDeckView
          data={data}
          settings={{ presentation: "posters" }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  await waitFor(() => {
    expect(screen.queryAllByRole("img")).toHaveLength(0)
    expect(screen.getByText("Movie 9")).toBeVisible()
    const rows = document.querySelector(
      ".platform-rip-rows",
    ) as HTMLElement
    expect(rows.scrollHeight).toBeLessThanOrEqual(
      rows.clientHeight + 1,
    )
  })
})

test("jobs without artwork use their space for rip status and preserve real warnings", async () => {
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  render(
    <main
      class="platform"
      style={{ inlineSize: "480px", blockSize: "280px" }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <RipDeckView
          data={{
            ...original,
            bays: [
              {
                ...defined(original.bays[0]),
                id: "healthy",
                name: "Bay 1",
                title: "Healthy rip",
                phase: "Reading disc",
              },
              {
                ...defined(original.bays[0]),
                id: "error",
                name: "Bay 2",
                title: "Troubled rip",
                problemText: "A sector could not be read.",
              },
            ],
          }}
          settings={{ presentation: "posters" }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  await waitFor(() => {
    expect(
      screen.getByRole("button", { name: /Healthy rip/ }),
    ).not.toHaveAttribute("data-warning", "true")
    expect(
      screen.getByRole("button", { name: /Troubled rip/ }),
    ).toHaveAttribute("data-warning", "true")
    expect(screen.getByText("Reading disc")).toBeVisible()
    expect(
      screen.getByText("A sector could not be read."),
    ).toBeVisible()
    expect(screen.queryByText("No artwork")).toBeNull()
    expect(
      document.querySelector(".platform-rip-poster"),
    ).toBeNull()
    expect(
      document.querySelector(".platform-rips"),
    ).toHaveAttribute("data-presentation", "rows")
  })
})

test("unpadded slot numbers leave title and progress readable in a narrow rail", async () => {
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  render(
    <main
      class="platform"
      style={{
        inlineSize: "300px",
        blockSize: "300px",
        padding: "12px",
      }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <RipDeckView
          data={{
            ...original,
            bays: [3, 4].map((percent) => ({
              ...defined(original.bays[0]),
              id: `bay-${percent}`,
              name: `0${percent} - Example Optical Drive`,
              slotNumber: percent,
              title: "Sample film",
              percent,
              phase: "Copying file",
            })),
          }}
          settings={{ presentation: "posters" }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  await document.fonts.ready
  await waitFor(() => {
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".platform-rip-row",
      ),
    )
    expect(rows).toHaveLength(2)
    rows.forEach((row) => {
      const name = defined(
        row.querySelector<HTMLElement>(
          ".platform-rip-number",
        ),
      )
      const title = defined(
        row.querySelector<HTMLElement>(
          ".platform-rip-title",
        ),
      )
      const percent = defined(
        row.querySelector<HTMLElement>(":scope > strong"),
      )
      const bounds = row.getBoundingClientRect()
      expect(name.textContent).toBe(
        String(rows.indexOf(row) + 3),
      )
      expect(name.clientWidth).toBeLessThan(50)
      expect(
        name.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(
        title.getBoundingClientRect().left,
      )
      expect(
        name.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(
        percent.getBoundingClientRect().left,
      )
      expect(title.clientWidth).toBeGreaterThan(120)
      expect(
        title.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(
        percent.getBoundingClientRect().left,
      )
      expect(
        title.getBoundingClientRect().bottom,
      ).toBeLessThanOrEqual(bounds.bottom)
      expect(
        percent.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(bounds.right)
    })
  })
})

test("a detail header keeps Back usable inside its small composed panel", async () => {
  await page.viewport(1024, 600)
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const onAction = vi.fn(async () => undefined)
  const user = userEvent.setup()
  const { container } = render(
    <main
      class="platform"
      style={{
        inlineSize: "280px",
        blockSize: "280px",
        padding: "12px",
      }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <h2 class="platform-panel-title">Rip Deck</h2>
        <RipDeckView
          data={{
            ...original,
            bays: [
              {
                ...defined(original.bays[0]),
                id: "bay-3",
                slotNumber: 3,
                name: "03 - Example Optical Drive",
                title: "Sample film",
                phase: "Copying file",
                percent: 78,
                remainingSeconds: 420,
              },
              {
                ...defined(original.bays[0]),
                id: "bay-4",
                slotNumber: 4,
                name: "04 - Other Optical Drive",
                title: "Another film",
                percent: 70,
              },
            ],
          }}
          isControlEnabled
          onAction={onAction}
        />
      </section>
    </main>,
  )
  await user.click(
    screen.getByRole("button", { name: /Sample film/ }),
  )
  const back = screen.getByRole("button", { name: "Back" })
  expect(back).toBeVisible()
  expect(
    screen.getByRole("heading", {
      name: "3 · Sample film",
    }),
  ).toBeVisible()
  expect(screen.getByText("7 minutes left")).toBeVisible()
  expect(screen.queryByText(/Optical Drive/)).toBeNull()
  expect(
    screen.queryByRole("button", { name: "Open" }),
  ).toBeNull()
  expect(
    screen.queryByText(/Tray controls are unavailable/),
  ).toBeNull()
  const panel = defined(
    container.querySelector<HTMLElement>(".platform-panel"),
  )
  const bounds = panel.getBoundingClientRect()
  const backBounds = back.getBoundingClientRect()
  expect(backBounds.top).toBeGreaterThanOrEqual(bounds.top)
  expect(backBounds.bottom).toBeLessThanOrEqual(
    bounds.bottom,
  )
  expect(backBounds.right).toBeLessThanOrEqual(bounds.right)
  const cancel = screen.getByRole("button", {
    name: "Cancel rip",
  })
  expect(
    cancel.getBoundingClientRect().bottom,
  ).toBeLessThanOrEqual(bounds.bottom)
  expect(panel.scrollHeight).toBeLessThanOrEqual(
    panel.clientHeight + 1,
  )
  await user.click(back)
  expect(
    screen.getByRole("button", { name: /Another film/ }),
  ).toBeVisible()
  expect(
    screen.getByRole("button", { name: /Sample film/ }),
  ).toBeVisible()
  expect(onAction).not.toHaveBeenCalled()
})

test("older channels keep slot labels stable when idle bays are filtered", async () => {
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  render(
    <RipDeckView
      data={{
        ...original,
        bays: [
          {
            ...defined(original.bays[0]),
            id: "idle",
            name: "01 - Optical Drive",
            state: "idle",
          },
          {
            ...defined(original.bays[0]),
            id: "active",
            name: "03 - Optical Drive",
            title: "Active film",
          },
          {
            ...defined(original.bays[0]),
            id: "tenth",
            name: "10 - Optical Drive",
            title: "Tenth film",
          },
        ],
      }}
      isControlEnabled
      onAction={vi.fn(async () => undefined)}
    />,
  )
  expect(
    screen.getByRole("button", { name: /^3 Active film/ }),
  ).toBeVisible()
  expect(
    screen.getByRole("button", { name: /^10 Tenth film/ }),
  ).toBeVisible()
  expect(screen.queryByText(/Optical Drive/)).toBeNull()
})

test("long titles and genuine errors leave the detail return outside scrolling content", async () => {
  await page.viewport(1024, 600)
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const { container } = render(
    <main
      class="platform"
      style={{
        inlineSize: "280px",
        blockSize: "220px",
        padding: "12px",
      }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: "12px" }}
      >
        <h2 class="platform-panel-title">Rip Deck</h2>
        <RipDeckView
          data={{
            ...original,
            alerts: [
              {
                message:
                  "Drive disconnected during the rip. ".repeat(
                    20,
                  ),
                driveIds: ["bay-one"],
              },
            ],
            bays: [
              {
                ...defined(original.bays[0]),
                title: "A very long film title ".repeat(10),
                problemText:
                  "A sector could not be read. ".repeat(20),
              },
            ],
          }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  const user = userEvent.setup()
  await user.click(
    screen.getByRole("button", {
      name: /A very long film title/,
    }),
  )
  const panel = defined(
    container.querySelector<HTMLElement>(".platform-panel"),
  )
  const back = screen.getByRole("button", { name: "Back" })
  const content = defined(
    container.querySelector<HTMLElement>(
      ".platform-rip-detail-content",
    ),
  )
  content.scrollTop = content.scrollHeight
  expect(content.scrollHeight).toBeGreaterThan(
    content.clientHeight,
  )
  expect(
    back.getBoundingClientRect().top,
  ).toBeGreaterThanOrEqual(
    panel.getBoundingClientRect().top,
  )
  expect(
    back.getBoundingClientRect().bottom,
  ).toBeLessThanOrEqual(
    panel.getBoundingClientRect().bottom,
  )
  expect(panel.scrollHeight).toBeLessThanOrEqual(
    panel.clientHeight + 1,
  )
  await user.click(back)
  expect(
    screen.queryByRole("button", { name: "Back" }),
  ).toBeNull()
})

test.each([
  { height: 156, alerts: [], isScrollable: false },
  {
    height: 300,
    alerts: [
      {
        message: "A read error occurred.",
        driveIds: ["disc-1"],
      },
    ],
    isScrollable: false,
  },
  {
    height: 300,
    isScrollable: true,
    alerts: [
      {
        message:
          "A read error occurred on a drive. ".repeat(64),
        driveIds: ["disc-1"],
      },
    ],
  },
])("wide rip rows fit both text lines in a $height px panel with or without a long notice", async ({
  height,
  alerts,
  isScrollable,
}) => {
  await page.viewport(1024, 600)
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const bays = [1, 2].map((slotNumber) => ({
    ...defined(original.bays[0]),
    id: `disc-${slotNumber}`,
    title: `Example disc ${slotNumber}`,
    phase: "Copying file",
  }))
  const { container } = render(
    <main
      class="platform"
      style={{
        padding: 0,
        inlineSize: "952px",
        blockSize: `${height}px`,
      }}
    >
      <section
        class="platform-panel"
        style={{ flex: 1, padding: 0 }}
      >
        <RipDeckView
          data={{ ...original, bays, alerts }}
          isControlEnabled
          onAction={vi.fn(async () => undefined)}
        />
      </section>
    </main>,
  )
  await waitFor(() =>
    expect(
      container.querySelector(".platform-rip-rows"),
    ).toHaveAttribute("data-density", "focus"),
  )
  for (const row of screen.getAllByRole("button", {
    name: /Example disc/,
  })) {
    const bounds = row.getBoundingClientRect()
    for (const text of [
      defined(
        row.querySelector(".platform-rip-title strong"),
      ),
      defined(
        row.querySelector(".platform-rip-title span"),
      ),
    ]) {
      const rectangle = text.getBoundingClientRect()
      expect(rectangle.top).toBeGreaterThanOrEqual(
        bounds.top,
      )
      expect(rectangle.bottom).toBeLessThanOrEqual(
        bounds.bottom,
      )
    }
  }
  const viewport = defined(
    container.querySelector(".platform-rip-scroll"),
  )
  await waitFor(() => {
    expect(
      viewport.hasAttribute("data-castkit-scroll"),
    ).toBe(isScrollable)
  })
})

test("a native touch can scroll the dashboard from a rip row and request a view from the device edge", async () => {
  await page.viewport(480, 500)
  const original = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const previousDevice = device.value
  const profile = buildDeviceProfile()
  device.value = profile
  vi.mocked(sendCommand).mockClear()
  try {
    const { container } = render(
      <DeviceViewNavigation
        deviceId={profile.id}
        viewId="clock"
      >
        <main class="platform">
          <div
            class="platform-layout"
            data-home-dashboard="true"
          >
            <div class="home-dashboard">
              <div class="home-group">
                <section
                  class="platform-panel"
                  style={{ blockSize: "180px" }}
                >
                  <RipDeckView
                    data={{
                      ...original,
                      alerts: [
                        {
                          message: "A read error occurred.",
                          driveIds: ["bay-one"],
                        },
                      ],
                    }}
                    isControlEnabled
                    onAction={vi.fn(async () => undefined)}
                  />
                </section>
                <section
                  class="platform-panel"
                  style={{ blockSize: "720px" }}
                >
                  More equipment
                </section>
              </div>
            </div>
          </div>
        </main>
      </DeviceViewNavigation>,
    )
    const dashboard = defined(
      container.querySelector(".platform-layout"),
    )
    const row = screen.getByRole("button", {
      name: /Sample movie/,
    })
    const viewport = defined(
      container.querySelector(".platform-rip-scroll"),
    )
    await waitFor(() => {
      expect(viewport.scrollHeight).toBe(
        viewport.clientHeight,
      )
      expect(viewport.clientHeight).toBeGreaterThan(85)
      expect(viewport).not.toHaveAttribute(
        "data-castkit-scroll",
      )
    })

    const frame =
      window.frameElement?.getBoundingClientRect()
    const swipe = async (
      target: HTMLElement,
      offset: number,
      direction: number,
    ) => {
      const bounds = target.getBoundingClientRect()
      const point = {
        x:
          bounds.left +
          bounds.width / 2 +
          (frame?.left ?? 0),
        y: bounds.top + offset + (frame?.top ?? 0),
        id: 0,
      }
      await cdp().send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point],
      })
      for (const distance of [20, 40, 60, 85]) {
        await cdp().send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            { ...point, y: point.y + direction * distance },
          ],
        })
      }
      await cdp().send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      })
    }
    await swipe(row, 90, -1)
    await expect
      .poll(() => dashboard.scrollTop)
      .toBeGreaterThan(0)
    expect(sendCommand).not.toHaveBeenCalled()

    await swipe(
      screen.getByRole("button", {
        name: "Pull inward from the top for audio",
      }),
      5,
      1,
    )
    expect(sendCommand).toHaveBeenCalledWith({
      action: "view",
      value: "now-playing",
    })
  } finally {
    device.value = previousDevice
    cancelViewSwipe()
  }
})
