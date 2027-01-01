import { randomUUID } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { dirname } from "node:path"
import type {
  ChannelSnapshot,
  ContractData,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import {
  evaluateServers,
  readServerThresholds,
} from "@castkit/sdk/serverHealth"
import { z } from "zod"

/**
 * A dismissed issue ends when its value falls this far below the dismissed
 * value, so a pool that empties and fills again reports again.
 */
const RECOVERED_POINTS = 2

/** Dismissed issues per channel: issue key to the whole percent it had. */
const savedSchema = z.record(
  z.string(),
  z.record(z.string(), z.number()),
)

/**
 * The server issues a person dismissed with "Got it".
 *
 * The server keeps them, so every display agrees and a restart does not bring
 * a dismissed issue back. A dismissed issue returns only when it gets worse.
 */
export const createServerAcknowledgements = ({
  file,
  onChanged,
}: {
  file?: string
  onChanged: () => void
}) => {
  const read = () => {
    if (!file || !existsSync(file)) return {}
    try {
      return savedSchema.parse(
        JSON.parse(readFileSync(file, "utf8")),
      )
    } catch (error) {
      // A damaged file must not stop CastKit; the issues only show again.
      console.warn(
        "Dismissed server issues could not be read.",
        error,
      )
      return {}
    }
  }
  const state = { channels: read() }
  const save = (channels: typeof state.channels) => {
    if (file) {
      mkdirSync(dirname(file), { recursive: true })
      const next = `${file}.${process.pid}.${randomUUID()}.next`
      writeFileSync(next, JSON.stringify(channels), {
        mode: 0o600,
      })
      renameSync(next, file)
    }
    state.channels = channels
  }
  return {
    /** Dismiss one current issue. False when the channel no longer reports it. */
    acknowledge: ({
      channel,
      key,
      settings,
    }: {
      channel: ChannelSnapshot
      key: string
      settings: Record<string, unknown>
    }) => {
      if (channel.type !== "servers.v1" || !channel.data)
        return false
      const issue = evaluateServers({
        data: channel.data as ContractData["servers.v1"],
        thresholds: readServerThresholds(settings),
      }).issues.find(
        (candidate) =>
          candidate.acknowledgement?.key === key,
      )
      if (!issue?.acknowledgement) return false
      save({
        ...state.channels,
        [channel.id]: {
          ...state.channels[channel.id],
          [key]: issue.acknowledgement.value,
        },
      })
      onChanged()
      return true
    },
    /** Forget dismissed issues that recovered. */
    observe: (channel: ChannelSnapshot) => {
      const dismissed = state.channels[channel.id]
      if (
        !dismissed ||
        channel.type !== "servers.v1" ||
        !channel.data
      )
        return
      const values = new Map<string, number>(
        (
          channel.data as ContractData["servers.v1"]
        ).hosts.flatMap((host) => [
          ...(host.pools ?? []).map(
            (pool) =>
              [
                `${host.id}:pool:${pool.name}`,
                pool.usedPercent,
              ] as const,
          ),
          ...(host.diskPercent === undefined
            ? []
            : [
                [
                  `${host.id}:disk`,
                  host.diskPercent,
                ] as const,
              ]),
        ]),
      )
      // An issue the channel leaves out keeps its entry: a missing reading is not a recovery.
      const kept = Object.entries(dismissed).filter(
        ([key, value]) =>
          (values.get(key) ?? value) >
          value - RECOVERED_POINTS,
      )
      if (kept.length === Object.keys(dismissed).length)
        return
      try {
        save({
          ...state.channels,
          [channel.id]: Object.fromEntries(kept),
        })
      } catch (error) {
        console.warn(
          "Dismissed server issues could not be saved.",
          error,
        )
      }
    },
    /** Add each Servers panel's dismissed issues to its settings. */
    apply: (view: ViewDefinition): ViewDefinition => {
      const panelIssues = (
        panel: ViewDefinition["panels"][number],
      ) =>
        panel.specId === "servers"
          ? state.channels[panel.bindings.data ?? ""]
          : undefined
      return view.panels.some(panelIssues)
        ? {
            ...view,
            panels: view.panels.map((panel) => {
              const acknowledgedServerIssues =
                panelIssues(panel)
              return acknowledgedServerIssues
                ? {
                    ...panel,
                    settings: {
                      ...panel.settings,
                      acknowledgedServerIssues,
                    },
                  }
                : panel
            }),
          }
        : view
    },
  }
}
