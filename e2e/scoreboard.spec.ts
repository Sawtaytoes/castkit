import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test"

/**
 * A game takes a display's own page by itself, steps back while a person uses
 * the display, and leaves when it is over.
 */

const publish = ({
  request,
  topic,
  payload,
}: {
  request: APIRequestContext
  topic: string
  payload: unknown
}) =>
  request.post("/__test__/mqtt", {
    data: { topic, payload },
  })

const publishGame = (
  request: APIRequestContext,
  more: Record<string, unknown> = {},
) =>
  publish({
    request,
    topic: "castkit/channels/game/fixture/set",
    payload: {
      isActive: true,
      expiresAtMs: Date.now() + 60_000,
      title: "Lantern Derby",
      players: [
        {
          id: "a",
          name: "Amber",
          place: 1,
          value: "31",
          color: 6,
        },
        {
          id: "b",
          name: "Robin",
          place: 2,
          value: "27",
          color: 9,
        },
      ],
      ...more,
    },
  })

const pullFromTop = async (page: Page) => {
  const bounds = await page
    .locator(".view-swipe-edge.is-top")
    .boundingBox()
  if (!bounds) throw new Error("Missing edge bounds")
  const positionX = bounds.x + bounds.width / 2
  const positionY = bounds.y + bounds.height / 2
  await page.mouse.move(positionX, positionY)
  await page.mouse.down()
  await page.mouse.move(positionX, positionY + 80, {
    steps: 3,
  })
  await page.mouse.up()
}

test("a game takes a display, a swipe takes it back for a while, and the end of the game returns it", async ({
  page,
  request,
}) => {
  await publishGame(request, {
    isActive: false,
    expiresAtMs: undefined,
  })
  await page.goto("/d/e2e-game")
  await expect(
    page.locator("[data-castkit-ready]"),
  ).toBeVisible()
  const title = page.getByRole("heading", {
    name: "Lantern Derby",
    exact: true,
  })
  await expect(title).toHaveCount(0)

  await publishGame(request)
  await expect(title).toBeVisible()
  await expect(
    page.locator(".scoreboard-player"),
  ).toHaveCount(2)

  await pullFromTop(page)
  await expect(title).toHaveCount(0)
  // A new score does not take the display from the person.
  await publishGame(request, { subtitle: "Round 4" })
  await expect(
    page.locator(".view-swipe-edge.is-top"),
  ).toBeVisible()
  await expect(title).toHaveCount(0)

  await publish({
    request,
    topic: "castkit/e2e-game/command",
    payload: { action: "view_release" },
  })
  await expect(title).toBeVisible()
  await expect(
    page.getByText("Round 4", { exact: true }),
  ).toBeVisible()

  await publishGame(request, {
    isActive: false,
    expiresAtMs: undefined,
  })
  await expect(title).toHaveCount(0)
})

test("a game whose producer stopped leaves the display at its end time", async ({
  page,
  request,
}) => {
  await publishGame(request, {
    expiresAtMs: Date.now() + 4000,
  })
  await page.goto("/d/e2e-game")
  const title = page.getByRole("heading", {
    name: "Lantern Derby",
    exact: true,
  })
  await expect(title).toBeVisible()
  await expect(title).toHaveCount(0, { timeout: 10_000 })
})
