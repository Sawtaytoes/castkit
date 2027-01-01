import { beforeEach, expect, test, vi } from "vitest"
import type { ConfiguredDevice } from "../config/env.ts"
import * as immichClient from "../immich/immichClient.ts"
import { createDeviceConfigStore } from "../state/deviceConfigStore.ts"
import { createViewDataStore } from "../state/viewDataStore.ts"
import { createPhotoFrameAdapter } from "./photoFrameAdapter.ts"

vi.mock("../immich/immichClient.ts", { spy: true })
vi.mock("../immich/photoFrameImage.ts", () => ({
  isPortraitImage: async () => false,
  preparePhotoFrameImage: async () => ({
    png: Buffer.from("photo"),
    mode: "letterbox",
  }),
}))

const DEVICE_ID = "living-room"

const buildAdapter = ({ query = "" } = {}) => {
  const deviceConfigStore = createDeviceConfigStore()
  const viewDataStore = createViewDataStore()
  deviceConfigStore.setPhotoQuery({
    deviceId: DEVICE_ID,
    queryText: query,
  })
  /** Whether each pushed frame had a photo. */
  const pushes: boolean[] = []
  const adapter = createPhotoFrameAdapter({
    immichConfig: {
      url: "http://immich.test",
      apiKey: "key",
    },
    getIntervalMinutes: () => 30,
    getRecencyHalfLifeDays: () => 30,
    getPeopleMinimum: () => 1,
    devices: [
      {
        id: DEVICE_ID,
        width: 800,
        height: 480,
        rotation: 0,
      } as unknown as ConfiguredDevice,
    ],
    deviceConfigStore,
    viewDataStore,
    getActiveView: () => "Photo Frame",
    pushDevice: async (deviceId) => {
      pushes.push(
        Boolean(viewDataStore.getPhotoFrame(deviceId)),
      )
      return true
    },
  })
  adapter.close()
  return { adapter, pushes }
}

beforeEach(() => {
  vi.mocked(
    immichClient.fetchPreviewJpeg,
  ).mockResolvedValue(Buffer.from("jpeg"))
  vi.mocked(immichClient.fetchFaceBoxes).mockResolvedValue(
    [],
  )
})

test("a panel keeps its old photo until the first photo after a start is here", async () => {
  const list = Promise.withResolvers<string>()
  vi.mocked(immichClient.pickRandomAssetId).mockReturnValue(
    list.promise,
  )
  const { adapter, pushes } = buildAdapter({
    query: "sunset",
  })

  const shown = adapter.showFirstPhoto(DEVICE_ID)
  await vi.waitFor(() => {
    expect(
      immichClient.pickRandomAssetId,
    ).toHaveBeenCalled()
  })
  expect(pushes).toEqual([])

  list.resolve("asset-1")
  await shown
  expect(pushes).toEqual([true])
})

test("a panel keeps its old photo when the photo list cannot be loaded", async () => {
  vi.mocked(
    immichClient.pickRandomAssetId,
  ).mockRejectedValue(new Error("offline"))
  vi.spyOn(console, "error").mockImplementation(() => {})
  const { adapter, pushes } = buildAdapter({
    query: "sunset",
  })

  await adapter.showFirstPhoto(DEVICE_ID)
  expect(pushes).toEqual([])

  // The next try, as the minute tick makes it.
  vi.mocked(
    immichClient.pickRandomAssetId,
  ).mockResolvedValue("asset-1")
  await adapter.refreshDevice(DEVICE_ID)
  expect(pushes).toEqual([true])
})

test("a panel without people and query still says how to set them", async () => {
  const { adapter, pushes } = buildAdapter()

  await adapter.showFirstPhoto(DEVICE_ID)
  expect(pushes).toEqual([false])
})
