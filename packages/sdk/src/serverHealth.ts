import type { ContractData } from "./contracts.ts"

/** Severity levels ordered from highest urgency to lowest. */
export type ServerHealthLevel =
  | "attention"
  | "watch"
  | "ok"
  | "none"

/** Numeric ordering used to compare severities without string tables. */
export const SERVER_HEALTH_RANK: Record<
  ServerHealthLevel,
  number
> = {
  attention: 3,
  watch: 2,
  ok: 1,
  none: 0,
}

/** One evaluated issue raised against a host. */
export type ServerHealthIssue = {
  hostId: string
  hostName: string
  level: "attention" | "watch"
  category:
    | "cpu"
    | "storage"
    | "memory"
    | "temperature"
    | "alerts"
    | "power-supply"
    | "ups"
    | "freshness"
  summary: string
  detail: string
  ageLabel?: string
  actionUrl?: string
  /** Set when a person can dismiss the issue until its value rises. */
  acknowledgement?: { key: string; value: number }
}

/** Dismissed issues: the whole percent each one had when a person dismissed it. */
export type AcknowledgedServerIssues = Record<
  string,
  number
>

/** The action a Servers panel sends when a person dismisses an issue. */
export const ACKNOWLEDGE_SERVER_ISSUE =
  "acknowledge_server_issue"

/** Read the dismissed issues that the server adds to a panel's settings. */
export const readAcknowledgedServerIssues = (
  settings?: Record<string, unknown>,
): AcknowledgedServerIssues => {
  const value = settings?.acknowledgedServerIssues
  return value &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === "number",
        ),
      )
    : {}
}

/** Editable attention and watch thresholds for a Servers panel. */
export type ServerHealthThresholds = {
  loadWatchPerCore: number
  loadAttentionPerThread: number
  storageWatchPercent: number
  storageAttentionPercent: number
  memoryWatchPercent: number
  memoryAttentionPercent: number
  cpuTempWatchC: number
  cpuTempAttentionC: number
  diskTempWatchC: number
  diskTempAttentionC: number
  staleWatchMinutes: number
  staleAttentionMinutes: number
  threadBusyThresholdPercent: number
}

/** Default attention rules shared by server activity checks and the view. */
export const DEFAULT_SERVER_THRESHOLDS: ServerHealthThresholds =
  {
    loadWatchPerCore: 1,
    loadAttentionPerThread: 1,
    storageWatchPercent: 90,
    storageAttentionPercent: 95,
    memoryWatchPercent: 85,
    memoryAttentionPercent: 95,
    cpuTempWatchC: 85,
    cpuTempAttentionC: 90,
    diskTempWatchC: 50,
    diskTempAttentionC: 55,
    staleWatchMinutes: 10,
    staleAttentionMinutes: 30,
    threadBusyThresholdPercent: 50,
  }

/** Summary of physical core and SMT thread occupancy. */
export type CoreThreadSummary = {
  totalCores: number
  idleCount: number
  singleThreadCount: number
  bothThreadsCount: number
  inUseCount: number
}

/** Result of evaluating a single host against thresholds. */
export type EvaluatedServerHost = {
  hostId: string
  level: ServerHealthLevel
  issues: ServerHealthIssue[]
}

/** Result of evaluating a full `servers.v1` snapshot. */
export type EvaluatedServers = {
  level: ServerHealthLevel
  attentionCount: number
  watchCount: number
  issues: ServerHealthIssue[]
  byHostId: Record<string, EvaluatedServerHost>
}

type ServerHost =
  ContractData["servers.v1"]["hosts"][number]

const readPositiveNumber = ({
  value,
  fallback,
}: {
  value: unknown
  fallback: number
}) => {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback
}

/** Read panel threshold overrides safely, falling back to defaults. */
export const readServerThresholds = (
  settings?: Record<string, unknown>,
) => ({
  loadWatchPerCore: readPositiveNumber({
    value: settings?.loadWatchPerCore,
    fallback: DEFAULT_SERVER_THRESHOLDS.loadWatchPerCore,
  }),
  loadAttentionPerThread: readPositiveNumber({
    value: settings?.loadAttentionPerThread,
    fallback:
      DEFAULT_SERVER_THRESHOLDS.loadAttentionPerThread,
  }),
  storageWatchPercent: readPositiveNumber({
    value: settings?.storageWatchPercent,
    fallback: DEFAULT_SERVER_THRESHOLDS.storageWatchPercent,
  }),
  storageAttentionPercent: readPositiveNumber({
    value: settings?.storageAttentionPercent,
    fallback:
      DEFAULT_SERVER_THRESHOLDS.storageAttentionPercent,
  }),
  memoryWatchPercent: readPositiveNumber({
    value: settings?.memoryWatchPercent,
    fallback: DEFAULT_SERVER_THRESHOLDS.memoryWatchPercent,
  }),
  memoryAttentionPercent: readPositiveNumber({
    value: settings?.memoryAttentionPercent,
    fallback:
      DEFAULT_SERVER_THRESHOLDS.memoryAttentionPercent,
  }),
  cpuTempWatchC: readPositiveNumber({
    value: settings?.cpuTempWatchC,
    fallback: DEFAULT_SERVER_THRESHOLDS.cpuTempWatchC,
  }),
  cpuTempAttentionC: readPositiveNumber({
    value: settings?.cpuTempAttentionC,
    fallback: DEFAULT_SERVER_THRESHOLDS.cpuTempAttentionC,
  }),
  diskTempWatchC: readPositiveNumber({
    value: settings?.diskTempWatchC,
    fallback: DEFAULT_SERVER_THRESHOLDS.diskTempWatchC,
  }),
  diskTempAttentionC: readPositiveNumber({
    value: settings?.diskTempAttentionC,
    fallback: DEFAULT_SERVER_THRESHOLDS.diskTempAttentionC,
  }),
  staleWatchMinutes: readPositiveNumber({
    value: settings?.staleWatchMinutes,
    fallback: DEFAULT_SERVER_THRESHOLDS.staleWatchMinutes,
  }),
  staleAttentionMinutes: readPositiveNumber({
    value: settings?.staleAttentionMinutes,
    fallback:
      DEFAULT_SERVER_THRESHOLDS.staleAttentionMinutes,
  }),
  threadBusyThresholdPercent: readPositiveNumber({
    value: settings?.threadBusyThresholdPercent,
    fallback:
      DEFAULT_SERVER_THRESHOLDS.threadBusyThresholdPercent,
  }),
})

/** Count idle, single-thread, and dual-thread physical cores from per-thread percentages. */
export const summarizeCoreThreads = ({
  coreThreads,
  hasSmt = false,
  busyThresholdPercent = DEFAULT_SERVER_THRESHOLDS.threadBusyThresholdPercent,
}: {
  coreThreads: NonNullable<
    NonNullable<ServerHost["cpu"]>["coreThreads"]
  >
  hasSmt?: boolean
  busyThresholdPercent?: number
}) => {
  const states = coreThreads.map((core) => {
    const isPrimaryBusy =
      core.primaryPercent >= busyThresholdPercent
    const isSecondaryBusy =
      hasSmt &&
      typeof core.secondaryPercent === "number" &&
      core.secondaryPercent >= busyThresholdPercent
    if (isPrimaryBusy && isSecondaryBusy) {
      return "both"
    }
    return isPrimaryBusy || isSecondaryBusy
      ? "single"
      : "idle"
  })
  const bothThreadsCount = states.filter(
    (state) => state === "both",
  ).length
  const singleThreadCount = states.filter(
    (state) => state === "single",
  ).length
  const idleCount = states.filter(
    (state) => state === "idle",
  ).length
  return {
    totalCores: coreThreads.length,
    idleCount,
    singleThreadCount,
    bothThreadsCount,
    inUseCount: singleThreadCount + bothThreadsCount,
  }
}

/** Whether a memory reading separates service usage from reclaimable cache. */
export const hasMemoryServiceSplit = (
  memory: ServerHost["memory"],
) =>
  memory !== undefined &&
  memory.totalGiB !== undefined &&
  memory.totalGiB > 0 &&
  memory.servicesGiB !== undefined

/** Calculate the service memory percentage excluding reclaimable filesystem cache. */
export const getServiceMemoryPercent = (
  memory: ServerHost["memory"],
) => {
  if (!memory) {
    return undefined
  }
  if (
    memory.totalGiB !== undefined &&
    memory.totalGiB > 0 &&
    memory.servicesGiB !== undefined
  ) {
    return (memory.servicesGiB / memory.totalGiB) * 100
  }
  return memory.usedPercentOnly
}

const evaluateCpuIssues = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const load15 = host.cpu?.load15
  const cores = host.cores
  const hasSmt = host.hasSmt === true
  const hasValidLoad =
    load15 !== undefined && cores !== undefined && cores > 0
  const threads = hasValidLoad
    ? hasSmt
      ? cores * 2
      : cores
    : 1
  const loadPerCore = hasValidLoad ? load15 / cores : 0
  const loadPerThread = hasValidLoad ? load15 / threads : 0
  const issues: ServerHealthIssue[] = !hasValidLoad
    ? []
    : thresholds.loadAttentionPerThread > 0 &&
        loadPerThread > thresholds.loadAttentionPerThread
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "cpu",
            summary: `${host.name} CPU overloaded`,
            detail: `15-min load ${loadPerThread.toFixed(2)} per thread; work is waiting`,
            ageLabel: host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : thresholds.loadWatchPerCore > 0 &&
          loadPerCore > thresholds.loadWatchPerCore
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "watch",
              category: "cpu",
              summary:
                hasSmt && loadPerCore > 1
                  ? `${host.name} using second threads`
                  : `${host.name} CPU busy`,
              detail: `15-min load ${loadPerCore.toFixed(2)} per core`,
              ageLabel: host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : []
  return issues
}

const evaluateStorageIssues = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const poolIssues = (host.pools ?? []).flatMap((pool) => {
    const acknowledgement = {
      key: `${host.id}:pool:${pool.name}`,
      value: Math.round(pool.usedPercent),
    }
    const capacityIssue: ServerHealthIssue[] =
      pool.usedPercent >= thresholds.storageAttentionPercent
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "attention",
              category: "storage",
              summary: `${host.name} pool ${pool.name} is ${Math.round(pool.usedPercent)}% full`,
              detail: "Free space before writes slow down",
              ageLabel: host.poolsAgeLabel ?? host.ageLabel,
              actionUrl: host.actionUrl,
              acknowledgement,
            },
          ]
        : pool.usedPercent >= thresholds.storageWatchPercent
          ? [
              {
                hostId: host.id,
                hostName: host.name,
                level: "watch",
                category: "storage",
                summary: `${host.name} pool ${pool.name} is ${Math.round(pool.usedPercent)}% full`,
                detail: `Approaching ${thresholds.storageAttentionPercent}%`,
                ageLabel:
                  host.poolsAgeLabel ?? host.ageLabel,
                actionUrl: host.actionUrl,
                acknowledgement,
              },
            ]
          : []
    const normalizedStatus = pool.statusText?.trim()
    const isPoolUnhealthy =
      pool.isHealthy === false ||
      (normalizedStatus !== undefined &&
        normalizedStatus !== "" &&
        normalizedStatus.toUpperCase() !== "ONLINE") ||
      (pool.diskErrors ?? 0) > 0
    const healthIssue: ServerHealthIssue[] = isPoolUnhealthy
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "storage",
            summary: `${host.name} pool ${pool.name} unhealthy`,
            detail:
              (pool.diskErrors ?? 0) > 0
                ? `${pool.diskErrors} disk errors reported`
                : `Pool status ${normalizedStatus || "degraded"}`,
            ageLabel: host.poolsAgeLabel ?? host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : pool.isScrubOverdue === true
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "watch",
              category: "storage",
              summary: `${host.name} pool ${pool.name} scrub overdue`,
              detail: "Scrub age exceeds threshold",
              ageLabel: host.poolsAgeLabel ?? host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : []
    return capacityIssue.concat(healthIssue)
  })
  const diskAcknowledgement = {
    key: `${host.id}:disk`,
    value: Math.round(host.diskPercent ?? 0),
  }
  const diskIssues: ServerHealthIssue[] =
    host.diskPercent === undefined
      ? []
      : host.diskPercent >=
          thresholds.storageAttentionPercent
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "attention",
              category: "storage",
              summary: `${host.name} disk is ${Math.round(host.diskPercent)}% full`,
              detail: "Free disk space soon",
              ageLabel: host.ageLabel,
              actionUrl: host.actionUrl,
              acknowledgement: diskAcknowledgement,
            },
          ]
        : host.diskPercent >= thresholds.storageWatchPercent
          ? [
              {
                hostId: host.id,
                hostName: host.name,
                level: "watch",
                category: "storage",
                summary: `${host.name} disk is ${Math.round(host.diskPercent)}% full`,
                detail: `Approaching ${thresholds.storageAttentionPercent}%`,
                ageLabel: host.ageLabel,
                actionUrl: host.actionUrl,
                acknowledgement: diskAcknowledgement,
              },
            ]
          : []
  return poolIssues.concat(diskIssues)
}

const evaluateMemoryIssues = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const memory = host.memory
  const hasSwapInUse = (memory?.swapUsedGiB ?? 0) > 0
  // Only evaluate percentage alerts when service usage is separated from cache.
  const servicePercent =
    memory &&
    memory.totalGiB !== undefined &&
    memory.totalGiB > 0 &&
    memory.servicesGiB !== undefined
      ? (memory.servicesGiB / memory.totalGiB) * 100
      : undefined
  const issues: ServerHealthIssue[] = !memory
    ? []
    : hasSwapInUse ||
        (servicePercent !== undefined &&
          servicePercent >=
            thresholds.memoryAttentionPercent)
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "memory",
            summary: `${host.name} memory full`,
            detail: hasSwapInUse
              ? `Swap in use (${memory.swapUsedGiB?.toFixed(1)} GiB)`
              : `${Math.round(servicePercent ?? 0)}% used by services`,
            ageLabel: memory.ageLabel ?? host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : servicePercent !== undefined &&
          servicePercent >= thresholds.memoryWatchPercent
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "watch",
              category: "memory",
              summary: `${host.name} memory high`,
              detail: `${Math.round(servicePercent)}% used by services`,
              ageLabel: memory.ageLabel ?? host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : []
  return issues
}

const evaluateTemperatureIssues = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const cpuAttentionC =
    host.cpuTempAttentionC ?? thresholds.cpuTempAttentionC
  const cpuWatchC =
    host.cpuTempWatchC ?? thresholds.cpuTempWatchC
  const cpuIssues: ServerHealthIssue[] =
    host.temperatureC === undefined
      ? []
      : host.temperatureC >= cpuAttentionC
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "attention",
              category: "temperature",
              summary: `${host.name} CPU hot`,
              detail: `${Math.round(host.temperatureC)} °C`,
              ageLabel:
                host.temperatureAgeLabel ?? host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : host.temperatureC >= cpuWatchC
          ? [
              {
                hostId: host.id,
                hostName: host.name,
                level: "watch",
                category: "temperature",
                summary: `${host.name} CPU warm`,
                detail: `${Math.round(host.temperatureC)} °C`,
                ageLabel:
                  host.temperatureAgeLabel ?? host.ageLabel,
                actionUrl: host.actionUrl,
              },
            ]
          : []
  const diskIssues: ServerHealthIssue[] =
    host.diskMaxTempC === undefined
      ? []
      : host.diskMaxTempC >= thresholds.diskTempAttentionC
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "attention",
              category: "temperature",
              summary: `${host.name} disk hot`,
              detail: `${Math.round(host.diskMaxTempC)} °C`,
              ageLabel: host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : host.diskMaxTempC >= thresholds.diskTempWatchC
          ? [
              {
                hostId: host.id,
                hostName: host.name,
                level: "watch",
                category: "temperature",
                summary: `${host.name} disk warm`,
                detail: `${Math.round(host.diskMaxTempC)} °C`,
                ageLabel: host.ageLabel,
                actionUrl: host.actionUrl,
              },
            ]
          : []
  return cpuIssues.concat(diskIssues)
}

const evaluateAlertAndPowerIssues = (host: ServerHost) => {
  const systemAlerts: ServerHealthIssue[] =
    (host.alerts?.critical ?? 0) > 0
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "alerts",
            summary: `${host.name} critical alert`,
            detail: `${host.alerts?.critical ?? 0} critical alert${host.alerts?.critical === 1 ? "" : "s"} active`,
            ageLabel:
              host.alerts?.ageLabel ?? host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : (host.alerts?.warning ?? 0) > 0
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "watch",
              category: "alerts",
              summary: `${host.name} warning alert`,
              detail: `${host.alerts?.warning ?? 0} warning alert${host.alerts?.warning === 1 ? "" : "s"} active`,
              ageLabel:
                host.alerts?.ageLabel ?? host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : []
  const powerSupplyIssues: ServerHealthIssue[] =
    host.hasUnderVoltage === true
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "power-supply",
            summary: `${host.name} under-voltage`,
            detail:
              "Low supply voltage can corrupt storage",
            ageLabel: host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : host.hasRecentThrottle === true
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "watch",
              category: "power-supply",
              summary: `${host.name} power throttled`,
              detail: "Throttled within the last day",
              ageLabel: host.ageLabel,
              actionUrl: host.actionUrl,
            },
          ]
        : []
  const upsIssues: ServerHealthIssue[] =
    host.isOnBattery === true
      ? [
          {
            hostId: host.id,
            hostName: host.name,
            level: "attention",
            category: "ups",
            summary: `${host.name} on battery`,
            detail: "UPS is running on battery power",
            ageLabel: host.ageLabel,
            actionUrl: host.actionUrl,
          },
        ]
      : []
  return systemAlerts
    .concat(powerSupplyIssues)
    .concat(upsIssues)
}

const readMonitoredHostUpdatedAt = (host: ServerHost) => {
  if (
    host.isOffline === true ||
    host.isStaleMonitored === false ||
    (host.isNotReporting === true &&
      host.isPartialReporting !== true) ||
    !host.updatedAt
  ) {
    return Number.NaN
  }
  return Date.parse(host.updatedAt)
}

const evaluateFreshnessIssues = ({
  host,
  thresholds,
  nowMs,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
  nowMs?: number
}) => {
  const parsedUpdatedAt =
    nowMs !== undefined
      ? readMonitoredHostUpdatedAt(host)
      : Number.NaN
  const ageMinutes =
    nowMs !== undefined && !Number.isNaN(parsedUpdatedAt)
      ? Math.max(0, (nowMs - parsedUpdatedAt) / 60_000)
      : undefined
  const issues: ServerHealthIssue[] =
    ageMinutes === undefined
      ? []
      : ageMinutes >= thresholds.staleAttentionMinutes
        ? [
            {
              hostId: host.id,
              hostName: host.name,
              level: "attention",
              category: "freshness",
              summary: `${host.name} not reporting`,
              detail: `No new reading for ${Math.round(ageMinutes)} min`,
              ageLabel: `${Math.round(ageMinutes)}m ago`,
              actionUrl: host.actionUrl,
            },
          ]
        : ageMinutes >= thresholds.staleWatchMinutes
          ? [
              {
                hostId: host.id,
                hostName: host.name,
                level: "watch",
                category: "freshness",
                summary: `${host.name} reading stale`,
                detail: `No new reading for ${Math.round(ageMinutes)} min`,
                ageLabel: `${Math.round(ageMinutes)}m ago`,
                actionUrl: host.actionUrl,
              },
            ]
          : []
  return issues
}

/** Evaluate all attention and watch rules for a single host. */
export const evaluateServerHost = ({
  host,
  thresholds = DEFAULT_SERVER_THRESHOLDS,
  nowMs,
  acknowledged = {},
}: {
  host: ServerHost
  thresholds?: ServerHealthThresholds
  nowMs?: number
  acknowledged?: AcknowledgedServerIssues
}) => {
  if (host.isOffline === true) {
    return {
      hostId: host.id,
      level: "none" as ServerHealthLevel,
      issues: [] as ServerHealthIssue[],
    }
  }
  const issues = evaluateCpuIssues({ host, thresholds })
    .concat(evaluateStorageIssues({ host, thresholds }))
    .concat(evaluateMemoryIssues({ host, thresholds }))
    .concat(evaluateTemperatureIssues({ host, thresholds }))
    .concat(evaluateAlertAndPowerIssues(host))
    .concat(
      evaluateFreshnessIssues({ host, thresholds, nowMs }),
    )
    .filter(
      ({ acknowledgement }) =>
        !acknowledgement ||
        acknowledgement.value >
          (acknowledged[acknowledgement.key] ?? -1),
    )
    .toSorted(
      (first, second) =>
        SERVER_HEALTH_RANK[second.level] -
        SERVER_HEALTH_RANK[first.level],
    )
  const highestIssueLevel =
    issues.reduce<ServerHealthLevel>(
      (highest, issue) =>
        SERVER_HEALTH_RANK[issue.level] >
        SERVER_HEALTH_RANK[highest]
          ? issue.level
          : highest,
      "ok",
    )
  const isUnconfigured =
    host.isNotReporting === true &&
    host.isPartialReporting !== true
  const level: ServerHealthLevel =
    issues.length > 0
      ? highestIssueLevel
      : isUnconfigured
        ? "none"
        : "ok"
  return {
    hostId: host.id,
    level,
    issues,
  }
}

/** Evaluate every host in a `servers.v1` snapshot and sort active issues by urgency. */
export const evaluateServers = ({
  data,
  thresholds = DEFAULT_SERVER_THRESHOLDS,
  nowMs,
  acknowledged,
}: {
  data: ContractData["servers.v1"]
  thresholds?: ServerHealthThresholds
  nowMs?: number
  acknowledged?: AcknowledgedServerIssues
}) => {
  const evaluatedHosts = data.hosts.map((host) =>
    evaluateServerHost({
      host,
      thresholds,
      nowMs,
      acknowledged,
    }),
  )
  const byHostId = Object.fromEntries(
    evaluatedHosts.map((evaluated) => [
      evaluated.hostId,
      evaluated,
    ]),
  )
  const issues = evaluatedHosts
    .flatMap((evaluated) => evaluated.issues)
    .toSorted(
      (first, second) =>
        SERVER_HEALTH_RANK[second.level] -
        SERVER_HEALTH_RANK[first.level],
    )
  const attentionCount = issues.filter(
    (issue) => issue.level === "attention",
  ).length
  const watchCount = issues.filter(
    (issue) => issue.level === "watch",
  ).length
  const level = evaluatedHosts.reduce<ServerHealthLevel>(
    (highest, evaluated) =>
      SERVER_HEALTH_RANK[evaluated.level] >
      SERVER_HEALTH_RANK[highest]
        ? evaluated.level
        : highest,
    "none",
  )
  return {
    level,
    attentionCount,
    watchCount,
    issues,
    byHostId,
  }
}

/** Whether a `servers.v1` snapshot has at least one Attention-level issue. */
export const hasServerAttention = ({
  data,
  settings,
  nowMs,
}: {
  data: ContractData["servers.v1"]
  settings?: Record<string, unknown>
  nowMs?: number
}) =>
  evaluateServers({
    data,
    thresholds: readServerThresholds(settings),
    nowMs,
    acknowledged: readAcknowledgedServerIssues(settings),
  }).attentionCount > 0

/** A GPU reading older than this says nothing about what runs now. */
const GPU_WORK_STALE_MS = 10 * 60_000

/** The hosts whose GPUs have work now. Idle and old readings are left out. */
export const getActiveGpuHosts = ({
  data,
  nowMs,
}: {
  data: ContractData["servers.v1"]
  nowMs: number
}) =>
  data.hosts.flatMap((host) => {
    const gpuWork = host.gpuWork
    if (!gpuWork?.tasks.length) return []
    const updatedAt = Date.parse(
      gpuWork.updatedAt ?? host.updatedAt ?? "",
    )
    return Number.isNaN(updatedAt) ||
      nowMs - updatedAt < GPU_WORK_STALE_MS
      ? [{ host, gpuWork }]
      : []
  })

/** Epoch ms timestamps when monitored hosts cross Watch or Attention staleness thresholds. */
export const getServerFreshnessDeadlines = ({
  data,
  thresholds = DEFAULT_SERVER_THRESHOLDS,
}: {
  data: ContractData["servers.v1"] | null | undefined
  thresholds?: ServerHealthThresholds
}) => {
  if (!data?.hosts.length) {
    return [] as number[]
  }
  const watchMs = thresholds.staleWatchMinutes * 60_000
  const attentionMs =
    thresholds.staleAttentionMinutes * 60_000
  const deadlines = new Set<number>()
  const addDeadline = (atMs: number) => {
    const ceiled = Math.ceil(atMs)
    if (Number.isFinite(ceiled)) {
      deadlines.add(ceiled)
    }
  }
  data.hosts.forEach((host) => {
    const parsedUpdatedAt = readMonitoredHostUpdatedAt(host)
    if (!Number.isFinite(parsedUpdatedAt)) {
      return
    }
    if (Number.isFinite(watchMs) && watchMs > 0) {
      addDeadline(parsedUpdatedAt + watchMs)
    }
    if (Number.isFinite(attentionMs) && attentionMs > 0) {
      addDeadline(parsedUpdatedAt + attentionMs)
    }
  })
  return Array.from(deadlines)
}
