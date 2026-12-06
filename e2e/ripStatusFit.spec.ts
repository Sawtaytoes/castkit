import type { ContractData } from "@castkit/sdk/contracts"
import { defined } from "@castkit/sdk/defined"
import { expect, test } from "@playwright/test"
import {
  aiUsageFixture,
  compositionFixture,
} from "../packages/slatecast/src/platform/fixtures.ts"
import { seedUsageReadability } from "./__fixtures__/usageReadability.ts"

test("both active rip rows stay readable as the combined view rotates", async ({
  page,
}, testInfo) => {
  const viewId = "rip-status-fit"
  const request = page.request
  await page.route(
    `**/api/display/view/${viewId}/media/**`,
    (route) =>
      route.fulfill({
        path: "assets/sample-photos/printer-camera-chamber.jpg",
        contentType: "image/jpeg",
      }),
  )
  await seedUsageReadability({ request, viewId })
  const source = compositionFixture.channels.rips
    ?.data as ContractData["rip-deck.v1"]
  const bays = [1, 2].map((slotNumber) => ({
    ...defined(source.bays[0]),
    id: `disc-${slotNumber}`,
    slotNumber,
    title: `THE_EXAMPLE_COLLECTION_D${slotNumber}`,
    phase: "Copying file",
    percent: 76,
  }))
  const publish = async (id: string, payload: unknown) => {
    expect(
      (
        await request.post("/__test__/mqtt", {
          data: {
            topic: `castkit/channels/${id}/set`,
            payload,
          },
        })
      ).ok(),
    ).toBe(true)
  }
  const publishRips = (
    data: Partial<ContractData["rip-deck.v1"]>,
  ) => publish(`rips/${viewId}`, { ...source, ...data })
  await publishRips({ bays, activeCount: bays.length })
  await publish(
    "usage/fixture",
    aiUsageFixture.channels.usage?.data,
  )
  await page.goto(`/view/${viewId}`)
  const panel = page.getByRole("region", {
    name: "Disc jobs",
  })
  const rows = panel.getByRole("button", {
    name: /THE_EXAMPLE_COLLECTION/,
  })
  await expect(rows).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)

  for (const [orientation, size] of [
    ["portrait", { width: 393, height: 700 }],
    ["landscape", { width: 760, height: 306 }],
  ] as const) {
    await page.setViewportSize(size)
    await expect
      .soft(
        page.getByText("Copying file", { exact: true }),
        orientation,
      )
      .toHaveCount(2)
    for (const row of await rows.all()) {
      await expect
        .soft(row, orientation)
        .toBeInViewport({ ratio: 0.99, timeout: 1000 })
      await expect
        .soft(row.getByText("Copying file"), orientation)
        .toBeInViewport({ ratio: 0.99, timeout: 1000 })
      await expect
        .soft(row.getByText("76%"), orientation)
        .toBeInViewport({ ratio: 0.99, timeout: 1000 })
    }
    await page.screenshot({
      path: testInfo.outputPath(
        `rip-status-${orientation}.png`,
      ),
      animations: "disabled",
      scale: "css",
    })
  }
  const thirdBay = {
    ...defined(bays[1]),
    id: "disc-3",
    slotNumber: 3,
    title: "THE_EXAMPLE_COLLECTION_D3",
  }
  const allBays = [...bays, thirdBay]
  const message = "A read error occurred on a drive. "
    .repeat(12)
    .trim()
  const alerts = [{ message, driveIds: [thirdBay.id] }]
  await publishRips({
    bays: allBays,
    activeCount: 3,
    alerts,
  })
  await expect(rows).toHaveCount(3)
  await expect(
    rows.first().getByText("Copying file"),
  ).toBeInViewport({ ratio: 0.99 })
  const scroll = panel.locator("[data-castkit-scroll]")
  await expect(scroll).toHaveCount(1)
  for (const [event, clientY] of [
    ["pointerdown", 60],
    ["pointermove", 4],
    ["pointerup", 4],
  ] as const) {
    await scroll.dispatchEvent(event, {
      pointerId: 42,
      isPrimary: true,
      pointerType: "touch",
      clientY,
    })
  }
  await expect(
    rows.last().getByText("Copying file"),
  ).toBeInViewport({ ratio: 0.99 })
  await expect(
    panel.getByRole("button", { name: "Back" }),
  ).toHaveCount(0)
  expect(
    await scroll.evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0)
  await publishRips({
    bays: [
      {
        ...defined(bays[0]),
        actions: [],
        state: "complete",
        phase: "Finished",
      },
      defined(bays[1]),
      thirdBay,
    ],
    activeCount: 2,
    alerts,
  })
  await expect(
    panel.getByText("Finished", { exact: true }),
  ).toHaveCount(1)
  for (const suffix of ["D2", "D3"]) {
    const active = panel.getByRole("button", {
      name: new RegExp(suffix),
    })
    await expect(
      active.getByText("Copying file"),
    ).toBeInViewport({ ratio: 0.99 })
    await expect(active.getByText("76%")).toBeInViewport({
      ratio: 0.99,
    })
  }
})
