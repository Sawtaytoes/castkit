import {
  render,
  screen,
  within,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import type { JSX } from "preact"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { createServerActivityData } from "./__fixtures__/serverActivity.ts"
import {
  createServersAttentionFixture,
  createServersHealthyFixture,
} from "./__fixtures__/serversFixture.ts"
import { CompositionNavigation } from "./CompositionNavigation.ts"
import { DisplayPropertiesContext } from "./displayProperties.ts"
import { ServersView } from "./ServersView.tsx"

const now = Date.parse("2026-12-16T14:30:30Z")

const renderInsidePanel = (ui: JSX.Element) =>
  render(
    <main class="platform">
      <section class="platform-panel">{ui}</section>
    </main>,
  )

test("renders Option A grouped cards, two-row SMT strips, compact rows, and all-clear notice", () => {
  renderInsidePanel(
    <ServersView
      data={createServersHealthyFixture(now)}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  expect(
    screen.getByText(/Nothing needs attention\./),
  ).toBeVisible()
  expect(
    screen.getByText(
      /4 Info alerts across reporting hosts/,
    ),
  ).toBeVisible()
  expect(
    screen.getByText(
      "11 of 32 cores · 2 with both threads",
    ),
  ).toBeVisible()
  expect(
    screen.getByText("3 of 8 cores · no SMT"),
  ).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS primary CPU threads",
    }),
  ).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS secondary SMT threads",
    }),
  ).toBeVisible()
  expect(
    screen.queryByRole("img", {
      name: "Backup NAS secondary SMT threads",
    }),
  ).toBeNull()
  expect(screen.getByText("est., planned")).toBeVisible()
  expect(screen.getByText("Off")).toBeVisible()

  const compactGroup = screen.getByRole("region", {
    name: "Single-board computers",
  })
  expect(
    within(compactGroup).getByText("DNS Node"),
  ).toBeVisible()
  expect(
    within(compactGroup).getByText("49 °C"),
  ).toBeVisible()
})

test("opens one server's details from an attention item and returns", async () => {
  const user = userEvent.setup()
  renderInsidePanel(
    <ServersView
      data={createServersAttentionFixture(now)}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )
  await user.click(
    screen.getByRole("button", {
      name: /Primary NAS CPU overloaded/i,
    }),
  )
  expect(
    screen.getByRole("heading", {
      name: "Primary NAS has more work than it can run",
    }),
  ).toBeVisible()
  expect(screen.getByText("75")).toBeVisible()
  expect(screen.getByText("Room for 64")).toBeVisible()
  expect(screen.getByText("11 too many")).toBeVisible()
  expect(screen.getByText(/Second thread/)).toBeVisible()
  expect(
    screen.getByText("App updates are available."),
  ).toBeInTheDocument()
  // No other server has a problem, so there is nothing to switch to.
  expect(
    screen.queryByRole("navigation", {
      name: "Servers that need attention",
    }),
  ).toBeNull()

  await user.click(
    screen.getByRole("button", { name: "Back" }),
  )
  expect(
    screen.getByRole("region", { name: "Servers" }),
  ).toBeVisible()
})

test("details switch only between servers that have a problem", async () => {
  const user = userEvent.setup()
  const fixture = createServersAttentionFixture(now)
  renderInsidePanel(
    <ServersView
      data={{
        hosts: fixture.hosts.map((host) =>
          host.id === fixture.hosts[1]?.id
            ? {
                ...host,
                pools: [{ name: "vault", usedPercent: 97 }],
              }
            : host,
        ),
      }}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  await user.click(
    screen.getByRole("button", {
      name: "Show Primary NAS details",
    }),
  )
  const tabs = within(
    screen.getByRole("navigation", {
      name: "Servers that need attention",
    }),
  )
  expect(
    tabs
      .getAllByRole("button")
      .map((button) => button.textContent),
  ).toEqual(["Primary NAS", "Backup NAS"])
  await user.click(
    tabs.getByRole("button", { name: "Backup NAS" }),
  )
  expect(
    screen.getByRole("heading", {
      name: "Backup NAS pool vault is 97% full",
    }),
  ).toBeVisible()
  expect(screen.queryByText(/Second thread/)).toBeNull()
})

test("details name both CPUs with their own load, temperature, and memory", async () => {
  const user = userEvent.setup()
  renderInsidePanel(
    <ServersView
      data={createServerActivityData({ nowMs: now })}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  await user.click(
    screen.getByRole("button", {
      name: "Show Primary NAS details",
    }),
  )
  const first = screen
    .getByRole("img", {
      name: "CPU 1: how busy each core is",
    })
    .closest("section") as HTMLElement
  expect(within(first).getByText(/62%/)).toBeVisible()
  expect(within(first).getByText("56°C")).toBeVisible()
  expect(
    within(first).getByText("45 of 252 GiB free"),
  ).toBeVisible()
  expect(
    first.querySelectorAll(".server-core"),
  ).toHaveLength(32)
  // A block is filled as far as its thread is busy.
  const [primary] = Array.from(
    first.querySelectorAll<HTMLElement>(
      '[data-thread="primary"]',
    ),
  )
  expect(primary?.style.blockSize).toBe("72%")
  const second = screen
    .getByRole("img", {
      name: "CPU 2: how busy each core is",
    })
    .closest("section") as HTMLElement
  expect(within(second).getByText("59°C")).toBeVisible()
})

test("a full pool can be dismissed, and a dismissed pool is not shown", async () => {
  const user = userEvent.setup()
  const onAcknowledge = vi.fn()
  const data = createServerActivityData({ nowMs: now })
  const settings = { presentation: "alerts" }
  const { rerender } = render(
    <ServersView
      data={data}
      settings={settings}
      now={now}
      onAcknowledge={onAcknowledge}
    />,
  )
  await user.click(
    screen.getByRole("button", {
      name: "Got it: Primary NAS pool media is 90% full",
    }),
  )
  expect(onAcknowledge).toHaveBeenCalledWith(
    "nas-primary:pool:media",
  )
  // The button answers the tap itself; the row behind it opens nothing.
  expect(
    screen.queryByRole("button", { name: "Back" }),
  ).toBeNull()
  rerender(
    <ServersView
      data={data}
      settings={{
        ...settings,
        acknowledgedServerIssues: {
          "nas-primary:pool:media": 90,
        },
      }}
      now={now}
      onAcknowledge={onAcknowledge}
    />,
  )
  expect(screen.queryByText(/pool media/)).toBeNull()
  expect(
    screen.getByRole("button", {
      name: "Show Primary NAS details",
    }),
  ).toBeVisible()
})

test("a display that cannot act offers no dismiss button", () => {
  renderInsidePanel(
    <ServersView
      data={createServerActivityData({ nowMs: now })}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  expect(
    screen.getByText("Primary NAS pool media is 90% full"),
  ).toBeVisible()
  expect(
    screen.queryByRole("button", { name: /Got it/ }),
  ).toBeNull()
})

test("alerts notify CompositionNavigation when details open and close", async () => {
  const user = userEvent.setup()
  const navigate = vi.fn(
    (update: () => void, _isDetail: boolean) => update(),
  )
  renderInsidePanel(
    <CompositionNavigation.Provider
      value={{
        navigate,
        release: vi.fn(),
        isDetailFocused: true,
      }}
    >
      <ServersView
        data={createServersAttentionFixture(now)}
        settings={{ presentation: "alerts" }}
        now={now}
      />
    </CompositionNavigation.Provider>,
  )
  await user.click(
    screen.getByRole("button", {
      name: "Show Primary NAS details",
    }),
  )
  expect(navigate).toHaveBeenLastCalledWith(
    expect.any(Function),
    true,
  )
  await user.click(
    screen.getByRole("button", { name: "Back" }),
  )
  expect(navigate).toHaveBeenLastCalledWith(
    expect.any(Function),
    false,
  )
})

test("overrides stale live ageLabel, avoids tinting usedPercentOnly memory bars, marks offline compact power supply as dash, and respects non-interactive displays", () => {
  const staleTime = Date.parse("2026-12-16T13:45:00Z")
  const fixture = createServersHealthyFixture(now)
  const hosts = [
    {
      ...fixture.hosts[0],
      updatedAt: new Date(staleTime).toISOString(),
      ageLabel: "live · 8:30 AM",
    },
    {
      ...fixture.hosts[1],
      memory: {
        totalGiB: 32,
        usedPercentOnly: 92,
      },
    },
    {
      id: "sbc-offline",
      name: "Offline Node",
      group: "Single-board computers",
      presentation: "compact-row" as const,
      isOffline: true,
      offlineLabel: "Off",
    },
  ]

  renderInsidePanel(
    <DisplayPropertiesContext.Provider
      value={{
        delivery: "browser",
        repaint: "instant",
        hasTouch: false,
      }}
    >
      <ServersView
        data={{ hosts }}
        settings={{ presentation: "overview" }}
        now={now}
      />
    </DisplayPropertiesContext.Provider>,
  )

  expect(screen.getByText("46m ago")).toBeVisible()
  expect(screen.queryByText("live · 8:30 AM")).toBeNull()
  expect(screen.queryByRole("button")).toBeNull()

  const backupCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(backupCard).not.toBeNull()
  const memoryFill = (backupCard as HTMLElement)
    .querySelectorAll(".servers-bar-fill")
    .item(1)
  expect(memoryFill?.getAttribute("data-intent")).toBeNull()

  const offlineRow = screen
    .getByText("Offline Node")
    .closest("tr")
  expect(offlineRow).not.toBeNull()
  const cells = within(
    offlineRow as HTMLElement,
  ).getAllByRole("cell")
  expect(cells[6]?.textContent).toBe("—")
})

test("shows the CPU share for a host without a load average, and claims no power state that nobody reported", () => {
  const base = {
    group: "PCs",
    updatedAt: new Date(now).toISOString(),
  }
  const sbc = {
    ...base,
    group: "Single-board computers",
    presentation: "compact-row" as const,
  }
  renderInsidePanel(
    <ServersView
      data={{
        hosts: [
          {
            ...base,
            id: "workstation",
            name: "Workstation",
            cpu: { busyPercent: 12.5 },
            memory: { totalGiB: 64, servicesGiB: 16 },
          },
          {
            ...base,
            id: "nas",
            name: "Loaded NAS",
            cores: 4,
            cpu: { load15: 1, busyPercent: 40 },
          },
          {
            ...sbc,
            id: "sbc-unknown",
            name: "Unknown Node",
          },
          {
            ...sbc,
            id: "sbc-good",
            name: "Good Node",
            hasUnderVoltage: false,
            hasRecentThrottle: false,
          },
        ],
      }}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const readRows = (name: string) =>
    Array.from(
      (
        screen.getByText(name).closest("article") as Element
      ).querySelectorAll(".servers-metric-row"),
    ).map((row) => row.textContent)
  expect(readRows("Workstation")).toEqual([
    "CPU13%used",
    "Memory25%used",
  ])
  expect(readRows("Loaded NAS")).toEqual([
    "CPU load0.25/core",
  ])

  const readPowerSupply = (name: string) =>
    within(
      screen.getByText(name).closest("tr") as HTMLElement,
    ).getAllByRole("cell")[6]?.textContent
  expect(readPowerSupply("Unknown Node")).toBe("—")
  expect(readPowerSupply("Good Node")).toBe("OK")
})

test("opens focus when clicking a metric bar, names the worst issue, and keeps alert buttons free of block elements", async () => {
  const user = userEvent.setup()
  const fixture = createServersHealthyFixture(now)
  const diskHotHost = {
    ...fixture.hosts[0],
    temperatureC: 52,
    temperatureAgeLabel: "45m ago",
    diskMaxTempC: 58,
    pools: [
      {
        name: "media",
        usedPercent: 70,
        isHealthy: false,
        statusText: "   ",
      },
    ],
  }

  const { unmount } = renderInsidePanel(
    <ServersView
      data={{ hosts: [diskHotHost] }}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  const alertButtons = screen.getAllByRole("button")
  expect(alertButtons.length).toBeGreaterThan(0)
  for (const button of alertButtons) {
    expect(button.querySelector("div")).toBeNull()
  }
  unmount()

  renderInsidePanel(
    <ServersView
      data={{ hosts: [diskHotHost] }}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const primaryCard = screen
    .getByText("Primary NAS")
    .closest("article")
  expect(primaryCard).not.toBeNull()
  const firstBar = (
    primaryCard as HTMLElement
  ).querySelector(".servers-bar")
  expect(firstBar).not.toBeNull()
  ;(firstBar as HTMLElement).scrollIntoView({
    block: "center",
  })
  const barRect = (
    firstBar as HTMLElement
  ).getBoundingClientRect()
  const hitTarget = document.elementFromPoint(
    barRect.left + barRect.width / 2,
    barRect.top + barRect.height / 2,
  )
  expect(hitTarget).toBeInstanceOf(HTMLButtonElement)
  expect(hitTarget?.className).toContain(
    "servers-card-trigger",
  )
  await user.click(hitTarget as HTMLElement)

  expect(
    screen.getByRole("heading", {
      name: /Primary NAS pool media unhealthy/,
    }),
  ).toBeVisible()
  const pool = screen
    .getByText("media")
    .closest<HTMLElement>(".server-storage-row")
  expect(pool).not.toBeNull()
  expect(
    within(pool as HTMLElement).getByText("degraded"),
  ).toBeInTheDocument()
})

test("keeps fresh relative labels non-stale, ignores blank labels, and says in the details that a quiet server's readings are old", async () => {
  const user = userEvent.setup()
  const fourHoursAgo = now - 4 * 60 * 60 * 1000
  const fixture = createServersHealthyFixture(now)
  const staleLiveHost = {
    ...fixture.hosts[0],
    updatedAt: new Date(fourHoursAgo).toISOString(),
    ageLabel: "12m ago",
    power: {
      watts: 351,
      methodLabel: "IPMI",
      ageLabel: "live · 8:30 AM",
    },
    temperatureC: 66,
    temperatureAgeLabel: "live · 8:30 AM",
  }
  const offlineHotHost = {
    ...fixture.hosts[1],
    isOffline: true,
    offlineLabel: "Off",
    temperatureC: 94,
    temperatureAgeLabel: "2m ago",
    ageLabel: "   ",
  }
  const labelOnlyHost = {
    ...fixture.hosts[2],
    updatedAt: undefined,
    ageLabel: "2m ago",
  }

  renderInsidePanel(
    <ServersView
      data={{
        hosts: [
          staleLiveHost,
          offlineHotHost,
          labelOnlyHost,
        ],
      }}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const backupCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(backupCard).not.toBeNull()
  expect(
    within(backupCard as HTMLElement).getByText("2m ago"),
  ).toHaveAttribute("data-stale", "false")

  const computeCard = screen
    .getByText("Compute Node")
    .closest("article")
  expect(computeCard).not.toBeNull()
  expect(
    within(computeCard as HTMLElement).getByText("2m ago"),
  ).toHaveAttribute("data-stale", "false")

  await user.click(
    screen.getByRole("button", {
      name: "Inspect Primary NAS",
    }),
  )
  // A server that went quiet says so first, whatever its last readings were.
  expect(
    screen.getByRole("heading", { name: /Primary NAS/ }),
  ).toBeVisible()
  expect(
    screen.getByText("No new reading for 240 min"),
  ).toBeInTheDocument()
})

test("renders custom CPU Watch state and boundary handling on non-SMT hosts", () => {
  const fixture = createServersHealthyFixture(now)
  const nonSmtBusyHost = {
    ...fixture.hosts[1],
    cores: 4,
    hasSmt: false,
    cpu: {
      load15: 3.2,
      busyPercent: 72,
      loadHistory: [
        { time: "10 AM", loadPerCore: 0.4 },
        { time: "11 AM", loadPerCore: 0.8 },
      ],
    },
  }

  const { unmount } = renderInsidePanel(
    <ServersView
      data={{ hosts: [nonSmtBusyHost] }}
      settings={{
        presentation: "overview",
        loadWatchPerCore: 0.75,
        loadAttentionPerThread: 1,
      }}
      now={now}
    />,
  )

  expect(
    screen.getByText("Backup NAS CPU busy"),
  ).toBeVisible()
  const card = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(card).not.toBeNull()
  expect(card?.getAttribute("data-level")).toBe("watch")
  const loadBar = (card as HTMLElement).querySelector(
    ".servers-bar",
  )
  expect(
    loadBar
      ?.querySelector(".servers-bar-fill")
      ?.getAttribute("data-intent"),
  ).toBe("watch")
  expect(
    loadBar?.querySelector(".servers-bar-tick"),
  ).not.toBeNull()

  unmount()

  renderInsidePanel(
    <ServersView
      data={{ hosts: [nonSmtBusyHost] }}
      settings={{
        presentation: "overview",
        loadWatchPerCore: 1,
        loadAttentionPerThread: 1,
      }}
      now={now}
    />,
  )
  const defaultCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(defaultCard?.getAttribute("data-level")).toBe("ok")
  expect(
    (defaultCard as HTMLElement)
      .querySelector(".servers-bar")
      ?.querySelector(".servers-bar-tick"),
  ).toBeNull()
})

test("an alert that arrives after an all-clear start still uses a wide panel", async () => {
  const healthy = createServersHealthyFixture(now)
  const view = (
    data:
      | typeof healthy
      | ReturnType<typeof createServerActivityData>,
  ) => (
    <main
      class="platform"
      style={{
        display: "flex",
        width: "964px",
        height: "200px",
      }}
    >
      <ServersView
        data={data}
        settings={{ presentation: "alerts" }}
        now={now}
      />
    </main>
  )
  await page.viewport(1024, 600)
  const { rerender } = render(view(healthy))
  expect(
    screen.getByText("All reporting servers OK"),
  ).toBeVisible()
  rerender(view(createServerActivityData({ nowMs: now })))
  expect(
    await screen.findByText(
      "Primary NAS has more work than it can run",
    ),
  ).toBeVisible()
})

test("each CPU keeps its readings when the server sends no core map", async () => {
  const user = userEvent.setup()
  const data = createServerActivityData({ nowMs: now })
  renderInsidePanel(
    <ServersView
      data={{
        hosts: data.hosts.map((host, index) =>
          index === 0
            ? {
                ...host,
                cpu: {
                  ...host.cpu,
                  coreThreads: undefined,
                },
              }
            : host,
        ),
      }}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  await user.click(
    screen.getByRole("button", {
      name: "Show Primary NAS details",
    }),
  )
  expect(screen.getByText("56°C")).toBeInTheDocument()
  expect(screen.getByText("59°C")).toBeInTheDocument()
  expect(
    screen.getByText("45 of 252 GiB free"),
  ).toBeInTheDocument()
  expect(screen.queryByText(/Second thread/)).toBeNull()
})

test("every server with a problem can be reached when there are many", async () => {
  await page.viewport(1024, 600)
  const user = userEvent.setup()
  const names = Array.from(
    { length: 12 },
    (_, index) => `Compute server ${index + 1}`,
  )
  render(
    <main
      class="platform"
      style={{
        display: "flex",
        width: "996px",
        height: "572px",
      }}
    >
      <ServersView
        data={{
          hosts: names.map((name) => ({
            id: name,
            name,
            group: "Servers",
            pools: [{ name: "vault", usedPercent: 97 }],
          })),
        }}
        settings={{ presentation: "overview" }}
        now={now}
      />
    </main>,
  )
  await user.click(
    screen.getByRole("button", {
      name: /Compute server 1 pool/,
    }),
  )
  const readTabs = () =>
    within(
      screen.getByRole("navigation", {
        name: "Servers that need attention",
      }),
    ).getAllByRole("button")
  const seen = new Set<string | null>()
  for (const _page of [1, 2, 3]) {
    const tabs = readTabs()
    for (const tab of tabs) {
      expect(
        tab.getBoundingClientRect().right,
      ).toBeLessThanOrEqual(996)
      seen.add(tab.textContent)
    }
    await user.click(tabs.at(-1) as HTMLElement)
  }
  expect(names.filter((name) => !seen.has(name))).toEqual(
    [],
  )
})
