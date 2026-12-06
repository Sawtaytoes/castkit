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
  for (const [id, payload] of [
    [
      `rips/${viewId}`,
      { ...source, bays, activeCount: bays.length },
    ],
    ["usage/fixture", aiUsageFixture.channels.usage?.data],
  ]) {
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
})
