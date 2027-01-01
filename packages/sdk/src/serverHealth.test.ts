import { expect, test } from "vitest"
import type { ContractData } from "./contracts.ts"
import {
  evaluateServerHost,
  evaluateServers,
  getActiveGpuHosts,
  getServerFreshnessDeadlines,
  getServiceMemoryPercent,
  hasServerAttention,
  readAcknowledgedServerIssues,
  readServerThresholds,
  summarizeCoreThreads,
} from "./serverHealth.ts"

type ServerHost =
  ContractData["servers.v1"]["hosts"][number]

const createHealthyServer = (
  overrides: Partial<ServerHost> = {},
): ServerHost => ({
  id: "nas-primary",
  name: "Primary NAS",
  group: "Servers",
  cores: 32,
  hasSmt: true,
  updatedAt: "2026-12-16T12:00:00Z",
  cpu: {
    load15: 8.6,
    busyPercent: 18,
  },
  memory: {
    totalGiB: 256,
    servicesGiB: 108,
    cacheGiB: 72,
    freeGiB: 76,
  },
  pools: [
    {
      name: "media",
      usedPercent: 84,
      isHealthy: true,
      statusText: "ONLINE",
    },
  ],
  power: {
    watts: 350,
    methodLabel: "IPMI",
  },
  temperatureC: 66,
  alerts: {
    critical: 0,
    warning: 0,
    info: 11,
  },
  ...overrides,
})

test("healthy server with info-only alerts and high ZFS cache stays OK", () => {
  const evaluated = evaluateServerHost({
    host: createHealthyServer(),
    nowMs: Date.parse("2026-12-16T12:01:00Z"),
  })
  expect(evaluated.level).toBe("ok")
  expect(evaluated.issues).toEqual([])
  expect(
    Math.round(
      getServiceMemoryPercent(
        createHealthyServer().memory,
      ) ?? 0,
    ),
  ).toBe(42)
})

test("CPU load above 1.0 per core is watch for SMT hosts and above 1.0 per thread is attention", () => {
  const watchHost = evaluateServerHost({
    host: createHealthyServer({
      cpu: { load15: 40, busyPercent: 55 },
    }),
  })
  expect(watchHost.level).toBe("watch")
  expect(watchHost.issues[0]?.summary).toContain(
    "using second threads",
  )

  const attentionHost = evaluateServerHost({
    host: createHealthyServer({
      cpu: { load15: 74.9, busyPercent: 71 },
    }),
  })
  expect(attentionHost.level).toBe("attention")
  expect(attentionHost.issues[0]?.summary).toContain(
    "CPU overloaded",
  )

  const nonSmtHost = evaluateServerHost({
    host: createHealthyServer({
      id: "nas-backup",
      name: "Backup NAS",
      cores: 8,
      hasSmt: false,
      cpu: { load15: 8.5, busyPercent: 80 },
    }),
  })
  expect(nonSmtHost.level).toBe("attention")
})

test("storage, memory, swap, alerts, temperature, under-voltage, UPS, and staleness trigger expected levels", () => {
  const poolWatch = evaluateServerHost({
    host: createHealthyServer({
      pools: [{ name: "archive", usedPercent: 91 }],
    }),
  })
  expect(poolWatch.level).toBe("watch")

  const poolFull = evaluateServerHost({
    host: createHealthyServer({
      pools: [{ name: "archive", usedPercent: 96 }],
    }),
  })
  expect(poolFull.level).toBe("attention")

  const swapActive = evaluateServerHost({
    host: createHealthyServer({
      memory: {
        totalGiB: 64,
        servicesGiB: 32,
        swapUsedGiB: 0.4,
      },
    }),
  })
  expect(swapActive.level).toBe("attention")
  expect(swapActive.issues[0]?.detail).toContain("Swap")

  const piHot = evaluateServerHost({
    host: createHealthyServer({
      id: "sbc-dns",
      name: "DNS Node",
      temperatureC: 77,
      cpuTempWatchC: 75,
      cpuTempAttentionC: 80,
      hasUnderVoltage: true,
    }),
  })
  expect(piHot.level).toBe("attention")
  expect(
    piHot.issues.map((issue) => issue.category),
  ).toEqual(["power-supply", "temperature"])

  const staleServer = evaluateServerHost({
    host: createHealthyServer({
      updatedAt: "2026-12-16T11:20:00Z",
    }),
    nowMs: Date.parse("2026-12-16T12:00:00Z"),
  })
  expect(staleServer.level).toBe("attention")
  expect(staleServer.issues[0]?.category).toBe("freshness")
})

test("offline workstations and planned unconfigured hosts are never flagged", () => {
  const offlinePc = evaluateServerHost({
    host: {
      id: "workstation-1",
      name: "Workstation",
      group: "Workstations",
      isOffline: true,
      offlineLabel: "Off",
      updatedAt: "2026-12-15T00:00:00Z",
    },
    nowMs: Date.parse("2026-12-16T12:00:00Z"),
  })
  expect(offlinePc.level).toBe("none")
  expect(offlinePc.issues).toEqual([])

  const plannedHost = evaluateServerHost({
    host: {
      id: "compute-1",
      name: "Compute Node",
      group: "Servers",
      isNotReporting: true,
      notReportingReason: "Metrics agent planned",
      power: { watts: null, isEstimated: true },
    },
    nowMs: Date.parse("2026-12-16T12:00:00Z"),
  })
  expect(plannedHost.level).toBe("none")
  expect(plannedHost.issues).toEqual([])
})

test("summarizeCoreThreads distinguishes spread physical cores from SMT-packed cores at 50% CPU", () => {
  const spread = summarizeCoreThreads({
    coreThreads: Array.from({ length: 32 }, () => ({
      primaryPercent: 100,
      secondaryPercent: 0,
    })),
    hasSmt: true,
  })
  expect(spread).toEqual({
    totalCores: 32,
    idleCount: 0,
    singleThreadCount: 32,
    bothThreadsCount: 0,
    inUseCount: 32,
  })

  const packed = summarizeCoreThreads({
    coreThreads: Array.from({ length: 32 }, (_, index) =>
      index < 16
        ? { primaryPercent: 100, secondaryPercent: 100 }
        : { primaryPercent: 0, secondaryPercent: 0 },
    ),
    hasSmt: true,
  })
  expect(packed).toEqual({
    totalCores: 32,
    idleCount: 16,
    singleThreadCount: 0,
    bothThreadsCount: 16,
    inUseCount: 16,
  })
})

test("hasServerAttention respects custom panel threshold overrides", () => {
  const data: ContractData["servers.v1"] = {
    hosts: [
      createHealthyServer({
        pools: [{ name: "media", usedPercent: 92 }],
      }),
    ],
  }
  expect(hasServerAttention({ data })).toBe(false)
  expect(
    hasServerAttention({
      data,
      settings: { storageAttentionPercent: 90 },
    }),
  ).toBe(true)
  expect(
    readServerThresholds({ storageAttentionPercent: "92" })
      .storageAttentionPercent,
  ).toBe(92)
  expect(evaluateServers({ data }).watchCount).toBe(1)
})

test("blank or whitespace-padded pool statusText does not trigger false attention alerts", () => {
  const paddedOnline = evaluateServerHost({
    host: createHealthyServer({
      pools: [
        {
          name: "media",
          usedPercent: 70,
          statusText: " ONLINE ",
        },
        {
          name: "apps",
          usedPercent: 40,
          statusText: "   ",
        },
      ],
    }),
  })
  expect(paddedOnline.level).toBe("ok")
  expect(paddedOnline.issues).toEqual([])

  const whitespaceDegraded = evaluateServerHost({
    host: createHealthyServer({
      pools: [
        {
          name: "media",
          usedPercent: 70,
          isHealthy: false,
          statusText: "   ",
        },
      ],
    }),
  })
  expect(whitespaceDegraded.level).toBe("attention")
  expect(whitespaceDegraded.issues[0]?.detail).toBe(
    "Pool status degraded",
  )
})

test("evaluates custom CPU Watch threshold on non-SMT hosts and keeps SMT summary accurate below 1.0 per core", () => {
  const nonSmtHost = createHealthyServer({
    name: "Edge Node",
    cores: 4,
    hasSmt: false,
    cpu: { load15: 3.2, busyPercent: 72 },
  })
  const customThresholds = readServerThresholds({
    loadWatchPerCore: 0.5,
    loadAttentionPerThread: 1.0,
  })
  const evaluated = evaluateServerHost({
    host: nonSmtHost,
    thresholds: customThresholds,
  })
  expect(evaluated.level).toBe("watch")
  expect(evaluated.issues).toHaveLength(1)
  expect(evaluated.issues[0]?.summary).toBe(
    "Edge Node CPU busy",
  )
  expect(evaluated.issues[0]?.detail).toBe(
    "15-min load 0.80 per core",
  )

  const defaultEvaluated = evaluateServerHost({
    host: nonSmtHost,
  })
  expect(defaultEvaluated.level).toBe("ok")
  expect(defaultEvaluated.issues).toEqual([])

  const smtBelowCoreCount = evaluateServerHost({
    host: createHealthyServer({
      name: "Primary NAS",
      cores: 10,
      hasSmt: true,
      cpu: { load15: 7.0, busyPercent: 35 },
    }),
    thresholds: customThresholds,
  })
  expect(smtBelowCoreCount.level).toBe("watch")
  expect(smtBelowCoreCount.issues[0]?.summary).toBe(
    "Primary NAS CPU busy",
  )

  const watchAboveAttention = evaluateServerHost({
    host: createHealthyServer({
      name: "Edge Node",
      cores: 4,
      hasSmt: false,
      cpu: { load15: 5.0, busyPercent: 95 },
    }),
    thresholds: readServerThresholds({
      loadWatchPerCore: 1.5,
      loadAttentionPerThread: 1.0,
    }),
  })
  expect(watchAboveAttention.level).toBe("attention")
  expect(watchAboveAttention.issues[0]?.summary).toBe(
    "Edge Node CPU overloaded",
  )
})

test("computes freshness deadlines only for monitored online reporting hosts", () => {
  const baseMs = Date.parse("2026-12-16T14:00:00Z")
  const iso = new Date(baseMs).toISOString()
  const deadlines = getServerFreshnessDeadlines({
    data: {
      hosts: [
        createHealthyServer({
          id: "monitored",
          updatedAt: iso,
        }),
        createHealthyServer({
          id: "offline",
          isOffline: true,
          updatedAt: iso,
        }),
        createHealthyServer({
          id: "unmonitored",
          isStaleMonitored: false,
          updatedAt: iso,
        }),
        createHealthyServer({
          id: "planned",
          isNotReporting: true,
          updatedAt: iso,
        }),
        createHealthyServer({
          id: "partial",
          isNotReporting: true,
          isPartialReporting: true,
          updatedAt: new Date(
            baseMs + 60_000,
          ).toISOString(),
        }),
      ],
    },
    thresholds: readServerThresholds({
      staleWatchMinutes: 10,
      staleAttentionMinutes: 25,
    }),
  })
  expect(
    deadlines.toSorted((first, second) => first - second),
  ).toEqual([
    baseMs + 10 * 60_000,
    baseMs + 11 * 60_000,
    baseMs + 25 * 60_000,
    baseMs + 26 * 60_000,
  ])

  expect(
    getServerFreshnessDeadlines({
      data: {
        hosts: [
          createHealthyServer({
            id: "monitored",
            updatedAt: iso,
          }),
        ],
      },
      thresholds: readServerThresholds({
        staleWatchMinutes: 1e305,
        staleAttentionMinutes: 1.00001,
      }),
    }),
  ).toEqual([baseMs + Math.ceil(1.00001 * 60_000)])
})

test("a dismissed storage issue stays away until its whole percent rises", () => {
  const evaluate = (usedPercent: number) =>
    evaluateServers({
      data: {
        hosts: [
          createHealthyServer({
            pools: [{ name: "media", usedPercent }],
          }),
        ],
      },
      acknowledged: { "nas-primary:pool:media": 90 },
    }).issues
  expect(evaluate(90.4)).toEqual([])
  expect(evaluate(91)[0]).toMatchObject({
    category: "storage",
    acknowledgement: {
      key: "nas-primary:pool:media",
      value: 91,
    },
  })
})

test("a dismissed full pool does not hide a disk fault or another pool", () => {
  const { issues } = evaluateServers({
    data: {
      hosts: [
        createHealthyServer({
          pools: [
            {
              name: "media",
              usedPercent: 96,
              isHealthy: false,
              statusText: "DEGRADED",
            },
            { name: "backups", usedPercent: 96 },
          ],
        }),
      ],
    },
    acknowledged: { "nas-primary:pool:media": 96 },
  })
  expect(issues).toHaveLength(2)
  expect(
    issues.filter(({ acknowledgement }) => acknowledgement),
  ).toMatchObject([
    {
      acknowledgement: { key: "nas-primary:pool:backups" },
    },
  ])
})

test("a panel whose only attention issue is dismissed is not active", () => {
  const data = {
    hosts: [
      createHealthyServer({
        pools: [{ name: "media", usedPercent: 96 }],
      }),
    ],
  }
  const nowMs = Date.parse("2026-12-16T12:01:00Z")
  expect(hasServerAttention({ data, nowMs })).toBe(true)
  expect(
    hasServerAttention({
      data,
      nowMs,
      settings: {
        acknowledgedServerIssues: {
          "nas-primary:pool:media": 96,
        },
      },
    }),
  ).toBe(false)
})

test("unusable dismissed-issue settings are ignored", () => {
  expect(readAcknowledgedServerIssues()).toEqual({})
  expect(
    readAcknowledgedServerIssues({
      acknowledgedServerIssues: ["a"],
    }),
  ).toEqual({})
  expect(
    readAcknowledgedServerIssues({
      acknowledgedServerIssues: { one: 90, two: "91" },
    }),
  ).toEqual({ one: 90 })
})

test("GPU work counts only while it is recent and has tasks", () => {
  const nowMs = Date.parse("2026-12-16T12:09:00Z")
  const gpuWork = {
    totalCount: 7,
    tasks: [
      {
        name: "Web coding",
        runs: [{ gpus: [{ name: "GPU 1" }] }],
      },
    ],
  }
  const count = (overrides: Partial<ServerHost>) =>
    getActiveGpuHosts({
      data: { hosts: [createHealthyServer(overrides)] },
      nowMs,
    }).length
  expect(count({ gpuWork })).toBe(1)
  expect(count({})).toBe(0)
  expect(
    count({ gpuWork: { ...gpuWork, tasks: [] } }),
  ).toBe(0)
  expect(
    count({
      gpuWork: {
        ...gpuWork,
        updatedAt: "2026-12-16T11:55:00Z",
      },
    }),
  ).toBe(0)
})
