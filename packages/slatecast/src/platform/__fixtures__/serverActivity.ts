import type { ContractData } from "@castkit/sdk/contracts"
import cameraPicture from "../../../../../assets/sample-photos/printer-camera-chamber.jpg"
import type { DisplaySnapshot } from "../protocol.ts"
import { pointsOverviewFixture } from "./pointsOverview.ts"
import { createServersAttentionFixture } from "./serversFixture.ts"

/** A busy pattern that never repeats exactly, without randomness. */
const wave = ({
  index,
  base,
  swing,
}: {
  index: number
  base: number
  swing: number
}) => base + Math.sin(index * 1.7) * swing

/** One overloaded two-CPU server whose GPUs run linked and separate jobs. */
export const createServerActivityData = ({
  nowMs,
  isOverloaded = true,
  hasGpuWork = true,
  fullPoolPercent = 90.2,
}: {
  nowMs: number
  isOverloaded?: boolean
  hasGpuWork?: boolean
  fullPoolPercent?: number
}) => {
  const base = createServersAttentionFixture(nowMs)
  const [server] = base.hosts
  if (!server) throw new Error("The fixture has no server")
  const gpu = (name: string, busyPercent: number) => ({
    name,
    busyPercent,
    temperatureC: 52,
  })
  return {
    ...base,
    hosts: [
      {
        ...server,
        cores: 64,
        cpu: {
          load15: isOverloaded ? 167.9 : 61,
          busyPercent: 60,
          coreThreads: Array.from(
            { length: 64 },
            (_, index) => ({
              primaryPercent: wave({
                index,
                base: 72,
                swing: 16,
              }),
              secondaryPercent: wave({
                index: index + 9,
                base: 50,
                swing: 9,
              }),
            }),
          ),
          packages: [
            {
              name: "CPU 1",
              coreCount: 32,
              busyPercent: 62,
              temperatureC: 56,
              memoryTotalGiB: 251.8,
              memoryFreeGiB: 45.4,
            },
            {
              name: "CPU 2",
              coreCount: 32,
              busyPercent: 59,
              temperatureC: 59,
              memoryTotalGiB: 251.9,
              memoryFreeGiB: 71.2,
            },
          ],
          loadHistory: [
            3.07, 3.3, 2.65, 2.7, 2.6, 3.4, 4.45, 4.3, 3.3,
            2.48, 2.62,
          ].map((loadPerCore, index) => ({
            time: `${7 + Math.floor((38 + index * 15) / 60)}:${String((38 + index * 15) % 60).padStart(2, "0")} PM`,
            loadPerCore: isOverloaded
              ? loadPerCore
              : loadPerCore / 3,
          })),
        },
        memory: { ...server.memory, cacheGiB: 114 },
        pools: [
          {
            name: "apps",
            usedPercent: 54.3,
            detailText: "3.8 of 6.9 TiB",
            isHealthy: true,
            statusText: "ONLINE",
          },
          {
            name: "media",
            usedPercent: fullPoolPercent,
            detailText: "279.8 of 310.3 TiB",
            isHealthy: true,
            statusText: "ONLINE",
          },
          {
            name: "backups",
            usedPercent: 69.6,
            detailText: "270.4 of 388.4 TiB",
            isHealthy: true,
            statusText: "ONLINE",
          },
        ],
        power: { watts: 1339, methodLabel: "IPMI" },
        temperatureC: 59,
        alerts: undefined,
        gpuWork: hasGpuWork
          ? {
              totalCount: 7,
              tasks: [
                {
                  name: "Table rehearsal",
                  detail: "Qwen 4 35B",
                  runs: [
                    {
                      gpus: [
                        gpu("ASUS 1", 9),
                        gpu("ASUS 2", 0),
                        gpu("ASUS 3", 100),
                      ],
                    },
                  ],
                },
                {
                  name: "Web coding",
                  detail: "ThinkingCap Qwen 4 35B",
                  runs: [
                    { gpus: [gpu("Sapphire", 34)] },
                    { gpus: [gpu("Gigabyte", 5)] },
                  ],
                },
                {
                  name: "Printed H1",
                  detail: "Gemma 4 E4B",
                  runs: [{ gpus: [gpu("ASRock", 30)] }],
                },
              ],
            }
          : undefined,
      },
      ...base.hosts.slice(1),
    ],
  } satisfies ContractData["servers.v1"]
}

const printer = ({
  id,
  name,
  part,
  percent,
  remainingMinutes,
}: {
  id: string
  name: string
  part: string
  percent: number
  remainingMinutes: number
}) => ({
  id,
  name,
  state: "printing" as const,
  jobName: `Office_Vertical_Display_${part}`,
  percent,
  remainingMinutes,
  cameraPath: cameraPicture,
  cameraIsLive: false,
})

const printers = [
  printer({
    id: "one",
    name: "Juniper",
    part: "Back_Cover_and_Clamps",
    percent: 9,
    remainingMinutes: 54,
  }),
  printer({
    id: "two",
    name: "Marigold",
    part: "Screen_Frame",
    percent: 31,
    remainingMinutes: 32,
  }),
  printer({
    id: "three",
    name: "Sage",
    part: "Stand",
    percent: 2,
    remainingMinutes: 232,
  }),
]

/** The Activity desk view with a server alert, GPU work, and up to three prints. */
export const serverActivityFixture = ({
  nowMs,
  printerCount = 0,
  acknowledgedServerIssues,
  ...options
}: {
  nowMs: number
  printerCount?: number
  acknowledgedServerIssues?: Record<string, number>
} & Partial<
  Parameters<typeof createServerActivityData>[0]
>): DisplaySnapshot => {
  const base = pointsOverviewFixture({
    isBusy: printerCount > 0,
  })
  const isOverloaded =
    options.isOverloaded !== false ||
    (options.fullPoolPercent ?? 0) >= 95
  return {
    ...base,
    view: {
      ...base.view,
      isControlEnabled: true,
      panels: [
        ...base.view.panels.map((panel) =>
          panel.specId === "ai-usage"
            ? {
                ...panel,
                // A panel's own height needs, as a plugin would set them.
                settings: {
                  ...panel.settings,
                  contentHeight: 150,
                  wideContentHeight: 104,
                },
              }
            : panel,
        ),
        {
          id: "servers",
          specId: "servers",
          bindings: { data: "servers" },
          settings: {
            presentation: "alerts",
            priority: 4,
            storageWatchPercent: 90,
            ...(acknowledgedServerIssues
              ? { acknowledgedServerIssues }
              : {}),
          },
        },
        {
          id: "gpus",
          specId: "gpu-work",
          bindings: { data: "servers" },
          settings: {},
        },
      ],
    },
    canControl: true,
    panelActivity: {
      ...base.panelActivity,
      servers: isOverloaded,
      gpus: options.hasGpuWork !== false,
    },
    channels: {
      ...base.channels,
      prints: {
        id: "prints",
        type: "printers.v1",
        status: "ready",
        data: { printers: printers.slice(0, printerCount) },
      },
      servers: {
        id: "servers",
        type: "servers.v1",
        status: "ready",
        data: createServerActivityData({
          nowMs,
          ...options,
        }),
      },
    },
  }
}
