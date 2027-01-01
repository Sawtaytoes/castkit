import { builtinContractSchemas } from "@castkit/sdk/contracts"
import { expect, test } from "vitest"
import { sourceContext } from "./__fixtures__/sourceContext.ts"
import {
  createMqttSource,
  normalizeMqttPayload,
} from "./mqtt.ts"

test("MQTT sources subscribe once per named channel and never depend on a display", async () => {
  const context = sourceContext({
    channels: [
      {
        id: "desk",
        name: "Desk",
        sourceId: "source",
        type: "now-playing.v1",
        settings: {},
      },
    ],
  })
  const adapter = createMqttSource(context)
  await adapter.start?.()
  expect(context.mqtt.subscribe).toHaveBeenCalledWith(
    "castkit/channels/desk/set",
  )
  adapter.handleMqttMessage?.({
    topic: "castkit/channels/desk/set",
    payload: JSON.stringify({
      title: "Track",
      artist: "Artist",
      isPlaying: true,
      position: 30,
    }),
  })
  expect(context.publish).toHaveBeenCalledWith({
    channelId: "desk",
    data: {
      title: "Track",
      artist: "Artist",
      isPlaying: true,
      positionSeconds: 30,
    },
  })
  adapter.handleMqttMessage?.({
    topic: "castkit/channels/desk/set",
    payload: "malformed",
  })
  expect(context.reportError).toHaveBeenCalledTimes(1)
  adapter.dispose()
  expect(context.mqtt.unsubscribe).toHaveBeenCalledWith(
    "castkit/channels/desk/set",
  )
})
test("MQTT actions use explicitly configured commands and cannot replace the action", async () => {
  const context = sourceContext({
    channels: [
      {
        id: "desk",
        name: "Desk",
        sourceId: "source",
        type: "entities.v1",
        settings: {
          commandTopic: "example/control",
          actions: ["toggle"],
        },
      },
    ],
  })
  const adapter = createMqttSource(context)
  await expect(
    adapter.executeAction?.({
      channelId: "desk",
      action: "unlock",
      payload: {},
    }),
  ).rejects.toThrow("does not allow")
  await adapter.executeAction?.({
    channelId: "desk",
    action: "toggle",
    payload: { action: "unlock" },
  })
  expect(context.mqtt.publish).toHaveBeenCalledWith({
    topic: "example/control",
    payload: '{"action":"toggle"}',
    isRetained: false,
  })
  adapter.dispose()
})

test("Now Playing MQTT roundtrips its selected media entity", () => {
  const channel = {
    id: "media",
    name: "Media",
    sourceId: "source",
    type: "now-playing.v1",
    settings: {},
  }
  const context = sourceContext({ channels: [channel] })
  const adapter = createMqttSource(context)
  const data = {
    title: "Track",
    artist: "Artist",
    isPlaying: true,
    positionSeconds: 30,
    entityId: "media_player.example",
  }
  adapter.handleMqttMessage?.({
    topic: "castkit/channels/media/set",
    payload: JSON.stringify(data),
  })
  expect(context.publish).toHaveBeenCalledWith({
    channelId: "media",
    data: builtinContractSchemas["now-playing.v1"].parse(
      data,
    ),
  })
  expect(
    normalizeMqttPayload({
      type: channel.type,
      data: {
        ...data,
        entityId: undefined,
        entity_id: "media_player.legacy",
      },
    }),
  ).toMatchObject({ entityId: "media_player.legacy" })
  expect(
    normalizeMqttPayload({
      type: channel.type,
      data: { ...data, entityId: 42 },
    }),
  ).not.toHaveProperty("entityId")
  adapter.dispose()
})

test("announcements MQTT normalizes both flat and wrapped payloads", () => {
  const flat = normalizeMqttPayload({
    type: "announcements.v1",
    data: {
      id: "ann-1",
      message: "Dinner is ready.",
      target: "All Speakers",
      targets: ["media_player.all_speakers"],
      atMs: 1_700_000_000_000,
      durationSeconds: 10,
    },
  })
  expect(
    builtinContractSchemas["announcements.v1"].parse(flat),
  ).toEqual({
    current: {
      id: "ann-1",
      message: "Dinner is ready.",
      target: "All Speakers",
      targets: ["media_player.all_speakers"],
      atMs: 1_700_000_000_000,
      durationSeconds: 10,
    },
  })

  const wrapped = normalizeMqttPayload({
    type: "announcements.v1",
    data: {
      current: {
        message: "The 3D print is finished.",
        title: "Workshop",
      },
    },
  })
  const parsedWrapped =
    builtinContractSchemas["announcements.v1"].parse(
      wrapped,
    )
  expect(parsedWrapped.current?.message).toBe(
    "The 3D print is finished.",
  )
  expect(parsedWrapped.current?.title).toBe("Workshop")
  expect(parsedWrapped.current?.id.length).toBeGreaterThan(
    0,
  )
})

test("camera-alert MQTT normalizes active and cleared payloads and clamps durationSeconds", () => {
  const active = normalizeMqttPayload({
    type: "camera-alert.v1",
    data: {
      isActive: true,
      id: "alert-1",
      label: "Entrance",
      reason: "person",
      atMs: 1_700_000_000_000,
      durationSeconds: 999,
    },
  })
  expect(
    builtinContractSchemas["camera-alert.v1"].parse(active),
  ).toEqual({
    isActive: true,
    id: "alert-1",
    label: "Entrance",
    reason: "person",
    atMs: 1_700_000_000_000,
    durationSeconds: 300,
  })

  const minimalActive = normalizeMqttPayload({
    type: "camera-alert.v1",
    data: {
      isActive: true,
      label: "Entrance",
      reason: "person",
      durationSeconds: 30,
    },
  })
  const parsedMinimal =
    builtinContractSchemas["camera-alert.v1"].parse(
      minimalActive,
    )
  expect(parsedMinimal).toMatchObject({
    isActive: true,
    label: "Entrance",
    reason: "person",
    durationSeconds: 30,
  })
  expect(typeof parsedMinimal.atMs).toBe("number")

  const cleared = normalizeMqttPayload({
    type: "camera-alert.v1",
    data: {
      isActive: false,
      id: "alert-2",
    },
  })
  expect(
    builtinContractSchemas["camera-alert.v1"].parse(
      cleared,
    ),
  ).toEqual({
    isActive: false,
    id: "alert-2",
  })
})

test("a scoreboard arrives from any configured topic unchanged", () => {
  const context = sourceContext({
    channels: [
      {
        id: "game",
        name: "Game",
        sourceId: "source",
        type: "scoreboard.v1",
        settings: { topic: "example/table/score" },
      },
    ],
  })
  const adapter = createMqttSource(context)
  const data = {
    isActive: true,
    expiresAtMs: 1_000_000,
    title: "Lantern Derby",
    players: [
      { id: "a", name: "Amber", place: null, value: "2" },
    ],
  }
  adapter.handleMqttMessage?.({
    topic: "example/table/score",
    payload: JSON.stringify(data),
  })
  expect(context.publish).toHaveBeenCalledWith({
    channelId: "game",
    data,
  })
  adapter.dispose()
})
