import {
  render,
  screen,
  within,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { expect, test } from "vitest"
import {
  serversAttentionFixture,
  serversHealthyFixture,
} from "./__fixtures__/serversFixture.ts"
import { ServersView } from "./ServersView.tsx"

const now = Date.parse("2026-12-16T14:30:30Z")

test("renders Option A grouped cards, two-row SMT strips, compact rows, and all-clear notice", () => {
  render(
    <main class="platform">
      <ServersView
        data={serversHealthyFixture}
        settings={{ presentation: "overview" }}
        now={now}
      />
    </main>,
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
    screen.getByLabelText(
      "Primary NAS primary CPU threads",
    ),
  ).toBeVisible()
  expect(
    screen.getByLabelText(
      "Primary NAS secondary SMT threads",
    ),
  ).toBeVisible()
  expect(
    screen.queryByLabelText(
      "Backup NAS secondary SMT threads",
    ),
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

test("opens a host focus view from an attention item, switches hosts via tabs, and returns", async () => {
  const user = userEvent.setup()
  render(
    <main class="platform">
      <ServersView
        data={serversAttentionFixture}
        settings={{ presentation: "overview" }}
        now={now}
      />
    </main>,
  )

  const cpuAlertButton = screen.getByRole("button", {
    name: /Primary NAS CPU overloaded/i,
  })
  expect(cpuAlertButton).toBeVisible()
  expect(
    screen.getByRole("button", {
      name: /Primary NAS pool media is 96% full/i,
    }),
  ).toBeVisible()

  await user.click(cpuAlertButton)

  expect(
    screen.getByText("Threads on each physical core"),
  ).toBeVisible()
  expect(screen.getByText("Thread A")).toBeVisible()
  expect(screen.getByText("Thread B")).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS CPU load per core history",
    }),
  ).toBeVisible()
  expect(
    screen.getByText("App updates are available."),
  ).toBeVisible()

  await user.click(
    screen.getByRole("button", { name: "Backup NAS" }),
  )
  expect(
    screen.getByText("3 of 8 cores · no SMT"),
  ).toBeVisible()
  expect(screen.queryByText("Thread B")).toBeNull()

  await user.click(
    screen.getByRole("button", { name: "All servers" }),
  )
  expect(
    screen.getByRole("region", { name: "Servers" }),
  ).toBeVisible()
})

test("renders compact attention alerts for active-only views and drills into host details", async () => {
  const user = userEvent.setup()
  render(
    <main class="platform">
      <ServersView
        data={serversAttentionFixture}
        settings={{ presentation: "alerts" }}
        now={now}
      />
    </main>,
  )

  expect(screen.getByText("Servers")).toBeVisible()
  const alertRow = screen.getByRole("button", {
    name: /Primary NAS CPU overloaded/i,
  })
  expect(alertRow).toBeVisible()

  await user.click(alertRow)
  expect(
    screen.getByRole("button", { name: "Alerts" }),
  ).toBeVisible()
  expect(
    screen.getByText("Threads on each physical core"),
  ).toBeVisible()

  await user.click(
    screen.getByRole("button", { name: "Alerts" }),
  )
  expect(
    screen.getByRole("button", {
      name: /Primary NAS CPU overloaded/i,
    }),
  ).toBeVisible()
})
