import type { ContractData } from "@castkit/sdk/contracts"

const buildCoreThreads = ({
  cores,
  hasSmt,
  busyCount,
  bothCount,
}: {
  cores: number
  hasSmt: boolean
  busyCount: number
  bothCount: number
}) =>
  Array.from({ length: cores }, (_, index) => ({
    primaryPercent:
      index < busyCount
        ? 78
        : index < busyCount + 2
          ? 22
          : 4,
    secondaryPercent: hasSmt
      ? index < bothCount
        ? 72
        : index < bothCount + 2
          ? 20
          : 3
      : null,
  }))

/**
 * Anonymized healthy fleet snapshot derived from `nowMs` so Storybook stays
 * current for interactive viewers and pinned under automated clock freezing.
 */
export const createServersHealthyFixture = (
  nowMs = Date.now(),
) => {
  const freshTimestamp = new Date(
    nowMs - 30_000,
  ).toISOString()
  const recentTimestamp = new Date(
    nowMs - 90_000,
  ).toISOString()
  return {
    updatedAt: freshTimestamp,
    hosts: [
      {
        id: "nas-primary",
        name: "Primary NAS",
        group: "Servers",
        groupSubtitle: "Storage and compute hosts",
        os: "TrueNAS 25.10",
        cpuName: "EPYC 7543",
        cores: 32,
        hasSmt: true,
        uptimeText: "up 19 days",
        sourceLabel: "TrueNAS + IPMI",
        updatedAt: freshTimestamp,
        ageLabel: "live · 8:30 AM",
        cpu: {
          load1: 11.2,
          load5: 9.8,
          load15: 8.64,
          busyPercent: 18.4,
          coreThreads: buildCoreThreads({
            cores: 32,
            hasSmt: true,
            busyCount: 11,
            bothCount: 2,
          }),
          loadHistoryLabel: "hourly mean, last 24 hours",
          loadHistory: [
            { time: "12 AM", loadPerCore: 0.42 },
            { time: "4 AM", loadPerCore: 0.65 },
            { time: "8 AM", loadPerCore: 0.38 },
            { time: "12 PM", loadPerCore: 1.15 },
            { time: "4 PM", loadPerCore: 0.92 },
            { time: "8 PM", loadPerCore: 0.27 },
          ],
        },
        memory: {
          totalGiB: 256,
          servicesGiB: 108,
          cacheGiB: 72,
          freeGiB: 76,
          label: "ECC",
          ageLabel: "live · 8:30 AM",
        },
        pools: [
          {
            name: "media",
            usedPercent: 86,
            detailText: "285.4 of 331.9 TiB",
            isHealthy: true,
            statusText: "ONLINE",
          },
          {
            name: "apps",
            usedPercent: 54,
            detailText: "3.7 of 6.9 TiB",
            isHealthy: true,
            statusText: "ONLINE",
          },
        ],
        poolsAgeLabel: "live · 8:30 AM",
        power: {
          watts: 351,
          methodLabel: "IPMI",
          ageLabel: "live · 8:30 AM",
        },
        temperatureC: 66,
        temperatureAgeLabel: "live · 8:30 AM",
        alerts: {
          critical: 0,
          warning: 0,
          info: 4,
          items: [
            {
              level: "info",
              message: "App updates are available.",
            },
          ],
        },
      },
      {
        id: "nas-backup",
        name: "Backup NAS",
        group: "Servers",
        groupSubtitle: "Storage and compute hosts",
        os: "TrueNAS",
        cpuName: "Atom C2750",
        cores: 8,
        hasSmt: false,
        uptimeText: "up 15 days",
        sourceLabel: "Remote TrueNAS",
        updatedAt: recentTimestamp,
        ageLabel: "live · 8:29 AM",
        cpu: {
          load15: 2.24,
          busyPercent: 21,
          coreThreads: buildCoreThreads({
            cores: 8,
            hasSmt: false,
            busyCount: 3,
            bothCount: 0,
          }),
        },
        memory: {
          totalGiB: 32,
          usedPercentOnly: 61,
          ageLabel: "live · 8:29 AM",
        },
        pools: [
          {
            name: "replica",
            usedPercent: 80,
            isHealthy: true,
            statusText: "ONLINE",
          },
        ],
        temperatureC: 43,
      },
      {
        id: "compute-node",
        name: "Compute Node",
        group: "Servers",
        groupSubtitle: "Storage and compute hosts",
        os: "Ubuntu 26.04",
        cpuName: "EPYC 7313P · 4 × GPU",
        cores: 16,
        hasSmt: true,
        modeText: "queue: idle",
        sourceLabel: "IPMI; metrics agent planned",
        isNotReporting: true,
        notReportingReason:
          "Metrics agent planned for CPU load, per-thread busy time, memory, and GPUs.",
        power: {
          watts: null,
          isEstimated: true,
          note: "Power will show with an est. badge until a wall meter is installed.",
        },
        temperatureC: 48,
        ageLabel: "live · 8:30 AM",
      },
      {
        id: "ha-main",
        name: "HA Main",
        group: "Home Assistant",
        groupSubtitle: "Automation instances",
        os: "Home Assistant OS",
        diskPercent: 33,
        isPartialReporting: true,
        notReportingReason:
          "Enable System Monitor CPU and memory sensors for full detail.",
        sourceLabel: "System Monitor",
        updatedAt: freshTimestamp,
        ageLabel: "live · 8:30 AM",
      },
      {
        id: "workstation-a",
        name: "Workstation A",
        group: "PCs",
        groupSubtitle: "Desktops",
        isOffline: true,
        offlineLabel: "Off",
        sourceLabel: "Power switch",
        ageLabel: "live · 8:30 AM",
      },
      {
        id: "sbc-dns",
        name: "DNS Node",
        group: "Single-board computers",
        groupSubtitle: "Compact rows",
        presentation: "compact-row",
        cores: 4,
        hasSmt: false,
        cpu: { load15: 0.44 },
        memory: { totalGiB: 4, servicesGiB: 1.1 },
        diskPercent: 28,
        temperatureC: 49,
        hasUnderVoltage: false,
        hasRecentThrottle: false,
        sourceLabel: "MQTT reporter",
        updatedAt: freshTimestamp,
        ageLabel: "live · 8:30 AM",
      },
      {
        id: "sbc-display",
        name: "Display Node",
        group: "Single-board computers",
        groupSubtitle: "Compact rows",
        presentation: "compact-row",
        cores: 4,
        hasSmt: false,
        cpu: { load15: 0.36 },
        memory: { totalGiB: 2, servicesGiB: 0.6 },
        diskPercent: 31,
        temperatureC: 52,
        hasUnderVoltage: false,
        hasRecentThrottle: false,
        sourceLabel: "MQTT reporter",
        updatedAt: freshTimestamp,
        ageLabel: "live · 8:30 AM",
      },
    ],
  } satisfies ContractData["servers.v1"]
}

/** Anonymized fleet snapshot with Attention-level CPU overload and full pool. */
export const createServersAttentionFixture = (
  nowMs = Date.now(),
) => {
  const base = createServersHealthyFixture(nowMs)
  return {
    ...base,
    hosts: base.hosts.map((host) =>
      host.id === "nas-primary"
        ? {
            ...host,
            cpu: {
              ...host.cpu,
              load15: 74.9,
              busyPercent: 71.2,
              coreThreads: buildCoreThreads({
                cores: 32,
                hasSmt: true,
                busyCount: 32,
                bothCount: 24,
              }),
            },
            pools: [
              {
                name: "media",
                usedPercent: 96,
                detailText: "318.6 of 331.9 TiB",
                isHealthy: true,
                statusText: "ONLINE",
              },
              {
                name: "apps",
                usedPercent: 55,
                detailText: "3.8 of 6.9 TiB",
                isHealthy: true,
                statusText: "ONLINE",
              },
            ],
            power: {
              watts: 463,
              methodLabel: "IPMI",
              ageLabel: "live · 8:30 AM",
            },
            temperatureC: 79,
          }
        : host,
    ),
  } satisfies ContractData["servers.v1"]
}
