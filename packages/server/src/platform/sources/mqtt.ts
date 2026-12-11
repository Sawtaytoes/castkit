import { builtinContractSchemas } from "@castkit/sdk/contracts"
import type {
  SourceContext,
  SourceFactory,
} from "@castkit/sdk/plugin"
import {
  parseAgendaPayload,
  parseNowPlayingPayload,
  parsePrintersPayload,
  parseQueuePayload,
  parseWeatherPayload,
} from "@castkit/shared/viewData/parsers"
import { normalizeAiUsage } from "./aiUsage.ts"
import { finiteNumber, record, textValue } from "./http.ts"
import { createSourceMedia } from "./mediaAssets.ts"
import { normalizeRipDeck } from "./ripDeck.ts"

/** Canonical contracts also accept CastKit's existing MQTT producer payloads. */
export const normalizeMqttPayload = ({
  type,
  data,
}: {
  type: string
  data: unknown
}) => {
  const raw = record(data)
  if (
    type === "now-playing.v1" &&
    typeof raw.title === "string"
  ) {
    const parsed = parseNowPlayingPayload({
      ...raw,
      artwork: raw.artwork ?? raw.artworkPath,
      position: raw.position ?? raw.positionSeconds,
      positionUpdatedAt:
        raw.positionUpdatedAt ?? raw.positionUpdatedAtMs,
      duration: raw.duration ?? raw.durationSeconds,
    })
    const entityId =
      textValue(raw.entityId) || textValue(raw.entity_id)
    return { ...parsed, ...(entityId ? { entityId } : {}) }
  }
  if (
    type === "announcements.v1" &&
    (typeof raw.message === "string" ||
      typeof record(raw.current).message === "string")
  ) {
    const entry =
      typeof record(raw.current).message === "string"
        ? record(raw.current)
        : raw
    const message = textValue(entry.message).trim()
    const atMs = finiteNumber(entry.atMs) ?? Date.now()
    const id =
      textValue(entry.id).trim() ||
      `${Math.trunc(atMs)}:${message.slice(0, 60)}`
    const title = textValue(entry.title).trim()
    const target = textValue(entry.target).trim()
    const targets = Array.isArray(entry.targets)
      ? entry.targets
          .map((value) =>
            textValue(value).trim().slice(0, 200),
          )
          .filter(Boolean)
          .slice(0, 50)
      : []
    const durationSeconds = finiteNumber(
      entry.durationSeconds,
    )
    return {
      current: {
        id: id.slice(0, 200),
        message: message.slice(0, 2000),
        ...(title ? { title: title.slice(0, 200) } : {}),
        ...(target ? { target: target.slice(0, 200) } : {}),
        ...(targets.length ? { targets } : {}),
        atMs,
        ...(durationSeconds !== undefined &&
        durationSeconds > 0
          ? {
              durationSeconds: Math.min(
                30,
                durationSeconds,
              ),
            }
          : {}),
      },
    }
  }
  if (
    type === "camera-alert.v1" &&
    typeof raw.isActive === "boolean"
  ) {
    const id = textValue(raw.id).trim().slice(0, 200)
    const label = textValue(raw.label).trim().slice(0, 200)
    const reason = textValue(raw.reason)
      .trim()
      .slice(0, 200)
    const atMs =
      finiteNumber(raw.atMs) ??
      (raw.isActive ? Date.now() : undefined)
    const durationSeconds = finiteNumber(
      raw.durationSeconds,
    )
    const expiresAtMs = finiteNumber(raw.expiresAtMs)
    return {
      isActive: raw.isActive,
      ...(id ? { id } : {}),
      ...(label ? { label } : {}),
      ...(reason ? { reason } : {}),
      ...(atMs !== undefined ? { atMs } : {}),
      ...(durationSeconds !== undefined &&
      durationSeconds > 0
        ? {
            durationSeconds: Math.min(300, durationSeconds),
          }
        : {}),
      ...(expiresAtMs !== undefined ? { expiresAtMs } : {}),
    }
  }
  const schema =
    builtinContractSchemas[
      type as keyof typeof builtinContractSchemas
    ]
  const canonical = schema?.safeParse(data)
  if (canonical?.success) {
    return canonical.data
  }
  if (
    type === "printers.v1" &&
    Array.isArray(raw.printers)
  ) {
    return parsePrintersPayload(data)
  }
  if (type === "agenda.v1" && Array.isArray(raw.events)) {
    return parseAgendaPayload(data)
  }
  if (type === "queue.v1" && Array.isArray(raw.items)) {
    return parseQueuePayload(data)
  }
  if (
    type === "weather.v1" &&
    typeof raw.temperature === "number"
  ) {
    return parseWeatherPayload(data)
  }
  if (type === "rip-deck.v1" && raw.ripDeck) {
    return normalizeRipDeck(data)
  }
  if (
    type === "ai-usage.v1" &&
    Array.isArray(raw.providers)
  ) {
    return normalizeAiUsage(data)
  }
  return data
}
const topicFor = ({
  context,
  channelId,
}: {
  context: SourceContext
  channelId: string
}) => {
  const channel = context.channels.find(
    (entry) => entry.id === channelId,
  )
  return (
    textValue(channel?.settings.topic) ||
    `${textValue(context.source.settings.topicPrefix) || "castkit/channels"}/${channelId}/set`
  )
}
/** Named MQTT channels never depend on a device identity. */
export const createMqttSource: SourceFactory = (
  context,
) => {
  const media = createSourceMedia(context)
  const hasChooser = context.channels.some(
    (channel) => channel.type === "queue-picker.v1",
  )
  const refreshPosters = () => {
    if (hasChooser) void media.warmChooserPosters()
  }
  const posterLifecycle = {
    timer: undefined as
      | ReturnType<typeof setInterval>
      | undefined,
  }
  return {
    getMedia: media.getMedia,
    start: async () => {
      if (!context.mqtt) {
        throw new Error("MQTT is not configured.")
      }
      refreshPosters()
      if (hasChooser)
        posterLifecycle.timer = setInterval(
          refreshPosters,
          300_000,
        )
      posterLifecycle.timer?.unref()
      await Promise.all(
        context.channels.map((channel) =>
          context.mqtt?.subscribe(
            topicFor({ context, channelId: channel.id }),
          ),
        ),
      )
    },
    dispose: () => {
      clearInterval(posterLifecycle.timer)
      context.channels.forEach((channel) => {
        void context.mqtt?.unsubscribe?.(
          topicFor({ context, channelId: channel.id }),
        )
      })
    },
    handleMqttMessage: ({ topic, payload }) => {
      context.channels
        .filter(
          (channel) =>
            topicFor({ context, channelId: channel.id }) ===
            topic,
        )
        .forEach((channel) => {
          try {
            const normalized = normalizeMqttPayload({
              type: channel.type,
              data: JSON.parse(payload),
            })
            const parsed =
              channel.type === "entities.v1"
                ? builtinContractSchemas[
                    "entities.v1"
                  ].safeParse(normalized)
                : undefined
            const data =
              parsed?.success && context.appendHistory
                ? {
                    entities: context.appendHistory({
                      channelId: channel.id,
                      entities: parsed.data.entities,
                      hours:
                        finiteNumber(
                          channel.settings.historyHours,
                        ) ?? 0,
                    }),
                  }
                : normalized
            context.publish({
              channelId: channel.id,
              data: media.rewrite({
                channelId: channel.id,
                data,
              }),
            })
          } catch {
            context.reportError({
              channelId: channel.id,
              error: "The MQTT payload is not valid JSON.",
            })
          }
        })
    },
    executeAction: async ({
      channelId,
      action,
      payload,
    }) => {
      const channel = context.channels.find(
        (entry) => entry.id === channelId,
      )
      const commandTopic = textValue(
        channel?.settings.commandTopic,
      )
      const actions = Array.isArray(
        channel?.settings.actions,
      )
        ? channel.settings.actions
        : []
      if (
        !context.mqtt ||
        !commandTopic ||
        !actions.includes(action)
      ) {
        throw new Error(
          "This MQTT channel does not allow that action.",
        )
      }
      await context.mqtt.publish({
        topic: commandTopic,
        payload: JSON.stringify({ ...payload, action }),
        isRetained: false,
      })
      return { ok: true }
    },
  }
}
