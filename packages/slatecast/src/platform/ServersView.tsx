import type { ContractData } from "@castkit/sdk/contracts"
import {
  type EvaluatedServerHost,
  evaluateServers,
  getServiceMemoryPercent,
  hasMemoryServiceSplit,
  readAcknowledgedServerIssues,
  readServerThresholds,
  type ServerHealthLevel,
  type ServerHealthThresholds,
  summarizeCoreThreads,
} from "@castkit/sdk/serverHealth"
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import { CompositionNavigation } from "./CompositionNavigation.ts"
import { useCompositionVisibility } from "./CompositionVisibility.ts"
import { useDisplayProperties } from "./displayProperties.ts"
import { ServerAlertsPanel } from "./ServerAlertsPanel.tsx"
import { ServerFocusView } from "./ServerFocusView.tsx"
import "./serversView.css"

type ServersData = ContractData["servers.v1"]
type ServerHost = ServersData["hosts"][number]

const PRIMARY_WARM_THRESHOLD = 15
const SECONDARY_WARM_THRESHOLD = 15

const parseAgeLabelMinutes = (label: string) => {
  const normalized = label.toLowerCase()
  if (
    normalized.startsWith("live") ||
    normalized.startsWith("simulated") ||
    normalized.startsWith("just now")
  ) {
    return 0
  }
  const secondsMatch =
    /^(\d+(?:\.\d+)?)\s*s(?:\b|ec)/i.exec(normalized)
  if (secondsMatch) {
    return Number(secondsMatch[1]) / 60
  }
  const minutesMatch =
    /^(\d+(?:\.\d+)?)\s*m(?:\b|in)/i.exec(normalized)
  if (minutesMatch) {
    return Number(minutesMatch[1])
  }
  const hoursMatch =
    /^(\d+(?:\.\d+)?)\s*h(?:\b|r|our)/i.exec(normalized)
  if (hoursMatch) {
    return Number(hoursMatch[1]) * 60
  }
  const daysMatch = /^(\d+(?:\.\d+)?)\s*d(?:\b|ay)/i.exec(
    normalized,
  )
  if (daysMatch) {
    return Number(daysMatch[1]) * 1440
  }
  return undefined
}

const formatAge = ({
  ageLabel,
  updatedAt,
  now,
  staleWatchMinutes,
}: {
  ageLabel?: string
  updatedAt?: string
  now: number
  staleWatchMinutes: number
}) => {
  const trimmedLabel = ageLabel?.trim() || undefined
  const labelAgeMinutes = trimmedLabel
    ? parseAgeLabelMinutes(trimmedLabel)
    : undefined
  if (updatedAt) {
    const parsed = Date.parse(updatedAt)
    if (!Number.isNaN(parsed)) {
      const ageMinutes = Math.max(
        0,
        (now - parsed) / 60_000,
      )
      if (ageMinutes >= staleWatchMinutes) {
        if (
          trimmedLabel &&
          labelAgeMinutes !== undefined &&
          labelAgeMinutes >= ageMinutes
        ) {
          return {
            text: trimmedLabel,
            isStale: true,
          }
        }
        const roundedMinutes = Math.round(ageMinutes)
        return {
          text:
            roundedMinutes < 60
              ? `${roundedMinutes}m ago`
              : `${Math.round(roundedMinutes / 60)}h ago`,
          isStale: true,
        }
      }
      if (trimmedLabel) {
        return {
          text: trimmedLabel,
          isStale:
            labelAgeMinutes !== undefined &&
            labelAgeMinutes >= staleWatchMinutes,
        }
      }
      return {
        text:
          ageMinutes < 1
            ? "live"
            : `${Math.round(ageMinutes)}m ago`,
        isStale: false,
      }
    }
  }
  if (trimmedLabel) {
    return {
      text: trimmedLabel,
      isStale:
        labelAgeMinutes === undefined ||
        labelAgeMinutes >= staleWatchMinutes,
    }
  }
  return undefined
}

const StatusPill = ({
  host,
  level,
}: {
  host?: ServerHost
  level: ServerHealthLevel
}) => {
  if (host?.isOffline === true) {
    return (
      <span class="servers-pill" data-level="none">
        <Icon path={ICON_PATHS.power} size="12px" />
        {host.offlineLabel || "Off"}
      </span>
    )
  }
  if (
    host?.isNotReporting === true &&
    host.isPartialReporting !== true &&
    level === "none"
  ) {
    return (
      <span class="servers-pill" data-level="none">
        <Icon path={ICON_PATHS.minus} size="12px" />
        Not reporting yet
      </span>
    )
  }
  if (level === "attention") {
    return (
      <span class="servers-pill" data-level="attention">
        <Icon path={ICON_PATHS.alertCircle} size="12px" />
        Attention
      </span>
    )
  }
  if (level === "watch") {
    return (
      <span class="servers-pill" data-level="watch">
        <Icon path={ICON_PATHS.alertTriangle} size="12px" />
        Watch
      </span>
    )
  }
  if (level === "ok") {
    return (
      <span class="servers-pill" data-level="ok">
        <Icon path={ICON_PATHS.check} size="12px" />
        OK
      </span>
    )
  }
  return (
    <span class="servers-pill" data-level="none">
      <Icon path={ICON_PATHS.minus} size="12px" />
      Not reporting yet
    </span>
  )
}

const _AlertLevelPill = ({
  level,
}: {
  level: "critical" | "warning" | "info"
}) => {
  if (level === "critical") {
    return <StatusPill level="attention" />
  }
  if (level === "warning") {
    return <StatusPill level="watch" />
  }
  return (
    <span class="servers-pill" data-level="info">
      <Icon path={ICON_PATHS.alertCircle} size="12px" />
      Info
    </span>
  )
}

const CoreThreadStrip = ({
  host,
  busyThresholdPercent,
  isLarge = false,
}: {
  host: ServerHost
  busyThresholdPercent: number
  isLarge?: boolean
}) => {
  const coreThreads = host.cpu?.coreThreads
  if (!coreThreads || coreThreads.length === 0) {
    return null
  }
  const hasSmt = host.hasSmt === true
  const columnsStyle = {
    gridTemplateColumns: `repeat(${coreThreads.length}, minmax(0, 1fr))`,
  }
  const primaryState = (percent: number) =>
    percent >= busyThresholdPercent
      ? "busy"
      : percent >= PRIMARY_WARM_THRESHOLD
        ? "warm"
        : "idle"
  const secondaryState = (
    percent: number | null | undefined,
  ) =>
    typeof percent === "number"
      ? percent >= busyThresholdPercent
        ? "busy"
        : percent >= SECONDARY_WARM_THRESHOLD
          ? "warm"
          : "idle"
      : "idle"
  return (
    <div
      class="servers-strip-wrap"
      data-labeled={String(isLarge)}
      data-large={String(isLarge)}
    >
      {isLarge ? (
        <span class="servers-strip-row-label">
          Thread A
        </span>
      ) : null}
      <div
        class="servers-strip-row"
        style={columnsStyle}
        role="img"
        aria-label={`${host.name} primary CPU threads`}
      >
        {coreThreads.map((core, index) => (
          <div
            key={`primary-${index}`}
            class="servers-strip-cell"
            data-thread="primary"
            data-state={primaryState(core.primaryPercent)}
            title={`Core ${index}, thread A: ${Math.round(core.primaryPercent)}%`}
          />
        ))}
      </div>
      {hasSmt ? (
        <>
          {isLarge ? (
            <span class="servers-strip-row-label">
              Thread B
            </span>
          ) : null}
          <div
            class="servers-strip-row"
            style={columnsStyle}
            role="img"
            aria-label={`${host.name} secondary SMT threads`}
          >
            {coreThreads.map((core, index) => {
              const secondaryPercent =
                core.secondaryPercent ?? 0
              return (
                <div
                  key={`secondary-${index}`}
                  class="servers-strip-cell"
                  data-thread="secondary"
                  data-state={secondaryState(
                    core.secondaryPercent,
                  )}
                  title={`Core ${index}, thread B: ${Math.round(secondaryPercent)}%`}
                />
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}

const formatCoreText = ({
  host,
  busyThresholdPercent,
}: {
  host: ServerHost
  busyThresholdPercent: number
}) => {
  const coreThreads = host.cpu?.coreThreads
  if (!coreThreads || coreThreads.length === 0) {
    return undefined
  }
  const summary = summarizeCoreThreads({
    coreThreads,
    hasSmt: host.hasSmt === true,
    busyThresholdPercent,
  })
  return host.hasSmt === true
    ? `${summary.inUseCount} of ${summary.totalCores} cores · ${summary.bothThreadsCount} with both threads`
    : `${summary.inUseCount} of ${summary.totalCores} cores · no SMT`
}

const CoreLegend = () => (
  <div class="servers-legend">
    <span class="servers-legend-item">
      <i class="servers-swatch" data-kind="primary" />
      Core with one busy thread
    </span>
    <span class="servers-legend-item">
      <i class="servers-swatch" data-kind="secondary" />
      Second thread also busy
    </span>
    <span class="servers-legend-item">
      <i class="servers-swatch" data-kind="idle" />
      Idle
    </span>
  </div>
)

const HostCard = ({
  host,
  evaluated,
  thresholds,
  now,
  isInteractive,
  onSelect,
}: {
  host: ServerHost
  evaluated: EvaluatedServerHost
  thresholds: ServerHealthThresholds
  now: number
  isInteractive: boolean
  onSelect: () => void
}) => {
  const hasSmt = host.hasSmt === true
  const cores = host.cores
  const load15 = host.cpu?.load15
  const threads =
    cores !== undefined
      ? cores * (hasSmt ? 2 : 1)
      : undefined
  const loadPerCore =
    load15 !== undefined && cores !== undefined
      ? load15 / cores
      : undefined
  const loadPerThread =
    load15 !== undefined && threads !== undefined
      ? load15 / threads
      : undefined
  const attentionPerCore = hasSmt
    ? thresholds.loadAttentionPerThread * 2
    : thresholds.loadAttentionPerThread
  const loadFillPercent =
    loadPerCore !== undefined && attentionPerCore > 0
      ? Math.min(
          100,
          (loadPerCore / attentionPerCore) * 100,
        )
      : undefined
  const watchTickPercent =
    attentionPerCore > 0 &&
    thresholds.loadWatchPerCore > 0 &&
    thresholds.loadWatchPerCore < attentionPerCore
      ? Math.min(
          100,
          (thresholds.loadWatchPerCore / attentionPerCore) *
            100,
        )
      : undefined
  const loadIntent =
    host.isOffline === true
      ? undefined
      : loadPerThread !== undefined &&
          thresholds.loadAttentionPerThread > 0 &&
          loadPerThread > thresholds.loadAttentionPerThread
        ? "attention"
        : loadPerCore !== undefined &&
            thresholds.loadWatchPerCore > 0 &&
            loadPerCore > thresholds.loadWatchPerCore
          ? "watch"
          : undefined
  // Windows has no load average, so its CPU row shows the share of time in use.
  const cpuBusyPercent =
    loadPerCore === undefined
      ? host.cpu?.busyPercent
      : undefined
  const memoryPercent = getServiceMemoryPercent(host.memory)
  const hasSplit = hasMemoryServiceSplit(host.memory)
  const hasSwapInUse = (host.memory?.swapUsedGiB ?? 0) > 0
  const memoryIntent = hasSwapInUse
    ? "attention"
    : hasSplit && memoryPercent !== undefined
      ? memoryPercent >= thresholds.memoryAttentionPercent
        ? "attention"
        : memoryPercent >= thresholds.memoryWatchPercent
          ? "watch"
          : undefined
      : undefined
  const cachePercent =
    host.memory?.cacheGiB !== undefined &&
    host.memory.totalGiB !== undefined &&
    host.memory.totalGiB > 0
      ? Math.round(
          (host.memory.cacheGiB / host.memory.totalGiB) *
            100,
        )
      : undefined
  const fullestPool = host.pools?.reduce<
    NonNullable<ServerHost["pools"]>[number] | undefined
  >(
    (fullest, pool) =>
      !fullest || pool.usedPercent > fullest.usedPercent
        ? pool
        : fullest,
    undefined,
  )
  const coreSummary = formatCoreText({
    host,
    busyThresholdPercent:
      thresholds.threadBusyThresholdPercent,
  })
  const age = formatAge({
    ageLabel: host.ageLabel,
    updatedAt: host.updatedAt,
    now,
    staleWatchMinutes: thresholds.staleWatchMinutes,
  })
  const subtitle = [
    host.os,
    host.cpuName
      ? `${host.cpuName}${cores ? `, ${cores}c${hasSmt ? `/${cores * 2}t` : ""}` : ""}`
      : undefined,
    host.uptimeText,
    host.modeText,
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <article
      class="servers-host-card"
      data-level={evaluated.level}
      data-interactive={String(isInteractive)}
    >
      {isInteractive ? (
        <button
          type="button"
          class="servers-card-trigger"
          aria-label={`Inspect ${host.name}`}
          onClick={onSelect}
        />
      ) : null}
      <div class="servers-host-head">
        <span class="servers-host-name">{host.name}</span>
        <StatusPill host={host} level={evaluated.level} />
      </div>
      <div class="servers-host-sub">{subtitle || " "}</div>

      {coreSummary ? (
        <>
          <div class="servers-core-head">
            <span class="servers-metric-label">Cores</span>
            <span class="servers-metric-value">
              {coreSummary}
            </span>
          </div>
          <CoreThreadStrip
            host={host}
            busyThresholdPercent={
              thresholds.threadBusyThresholdPercent
            }
          />
        </>
      ) : null}

      {loadPerCore !== undefined &&
      loadFillPercent !== undefined ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">CPU load</span>
          <div class="servers-bar">
            <div
              class="servers-bar-fill"
              data-intent={loadIntent}
              style={{
                inlineSize: `${loadFillPercent}%`,
              }}
            />
            {watchTickPercent !== undefined ? (
              <span
                class="servers-bar-tick"
                style={{
                  insetInlineStart: `${watchTickPercent}%`,
                }}
              />
            ) : null}
          </div>
          <span class="servers-metric-value">
            {loadPerCore.toFixed(2)}
            <small>/core</small>
          </span>
        </div>
      ) : null}

      {cpuBusyPercent !== undefined ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">CPU</span>
          <div class="servers-bar">
            <div
              class="servers-bar-fill"
              style={{ inlineSize: `${cpuBusyPercent}%` }}
            />
          </div>
          <span class="servers-metric-value">
            {Math.round(cpuBusyPercent)}%<small>used</small>
          </span>
        </div>
      ) : null}

      {memoryPercent !== undefined ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">Memory</span>
          <div class="servers-bar">
            <div
              class="servers-bar-fill"
              data-intent={memoryIntent}
              style={{
                inlineSize: `${Math.min(100, memoryPercent)}%`,
              }}
            />
          </div>
          <span class="servers-metric-value">
            {Math.round(memoryPercent)}%
            <small>
              {hasSwapInUse
                ? "swap active"
                : cachePercent
                  ? `+ ${cachePercent}% cache`
                  : "used"}
            </small>
          </span>
        </div>
      ) : null}

      {fullestPool ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">
            Fullest pool
          </span>
          <div class="servers-bar">
            <div
              class="servers-bar-fill"
              data-intent={
                fullestPool.usedPercent >=
                thresholds.storageAttentionPercent
                  ? "attention"
                  : fullestPool.usedPercent >=
                      thresholds.storageWatchPercent
                    ? "watch"
                    : undefined
              }
              style={{
                inlineSize: `${Math.min(100, fullestPool.usedPercent)}%`,
              }}
            />
            <span
              class="servers-bar-tick"
              style={{
                insetInlineStart: `${Math.min(100, thresholds.storageAttentionPercent)}%`,
              }}
            />
          </div>
          <span class="servers-metric-value">
            {Math.round(fullestPool.usedPercent)}%
            <small>{fullestPool.name}</small>
          </span>
        </div>
      ) : host.diskPercent !== undefined ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">Disk</span>
          <div class="servers-bar">
            <div
              class="servers-bar-fill"
              data-intent={
                host.diskPercent >=
                thresholds.storageAttentionPercent
                  ? "attention"
                  : host.diskPercent >=
                      thresholds.storageWatchPercent
                    ? "watch"
                    : undefined
              }
              style={{
                inlineSize: `${Math.min(100, host.diskPercent)}%`,
              }}
            />
            <span
              class="servers-bar-tick"
              style={{
                insetInlineStart: `${Math.min(100, thresholds.storageAttentionPercent)}%`,
              }}
            />
          </div>
          <span class="servers-metric-value">
            {Math.round(host.diskPercent)}%
          </span>
        </div>
      ) : null}

      {host.power || host.temperatureC !== undefined ? (
        <div class="servers-metric-row">
          <span class="servers-metric-label">Power</span>
          <span class="servers-metric-value servers-power-value">
            {host.power ? (
              host.power.watts !== undefined &&
              host.power.watts !== null ? (
                <>
                  {Math.round(host.power.watts)} W
                  <small>
                    {host.power.isEstimated
                      ? "est."
                      : host.power.methodLabel}
                  </small>
                </>
              ) : (
                <small>
                  {host.power.isEstimated
                    ? "est., planned"
                    : "not measured"}
                </small>
              )
            ) : (
              <small>not measured</small>
            )}
          </span>
          <span class="servers-metric-value">
            {host.temperatureC !== undefined
              ? `CPU ${Math.round(host.temperatureC)} °C`
              : ""}
          </span>
        </div>
      ) : null}

      {host.notReportingReason ? (
        <p class="servers-card-note">
          {host.notReportingReason}
        </p>
      ) : null}

      <div class="servers-card-source">
        <span>{host.sourceLabel ?? ""}</span>
        {age ? (
          <span
            class="servers-age"
            data-stale={String(age.isStale)}
          >
            {age.text}
          </span>
        ) : null}
      </div>
    </article>
  )
}

/**
 * Grouped-cards server overview (Option A) with two-row physical/SMT core
 * strips, an in-place host focus view, and a compact Attention alerts mode for
 * active-only dashboards.
 */
export const ServersView = ({
  data,
  settings,
  now,
  onAcknowledge,
}: {
  data: ServersData
  settings: Record<string, unknown>
  now: number
  /** Dismiss an issue until it gets worse. Absent when the display cannot act. */
  onAcknowledge?: (issueKey: string) => void
}) => {
  const properties = useDisplayProperties()
  const navigation = useContext(CompositionNavigation)
  const releaseFocus = useRef(navigation?.release)
  releaseFocus.current = navigation?.release
  const isVisible = useCompositionVisibility()
  const [selectedHostId, setSelectedHostId] = useState<
    string | undefined
  >(undefined)
  const thresholds = readServerThresholds(settings)
  const evaluated = evaluateServers({
    data,
    thresholds,
    nowMs: now,
    acknowledged: readAcknowledgedServerIssues(settings),
  })
  const isAlertsMode = settings.presentation === "alerts"
  const isWatchIncluded =
    settings.isWatchIncludedInAlerts !== false
  const selectedHost =
    properties.isInteractive && selectedHostId
      ? data.hosts.find(
          (host) => host.id === selectedHostId,
        )
      : undefined

  const selectHost = (hostId: string | undefined) => {
    if (!properties.isInteractive && hostId !== undefined) {
      return
    }
    const update = () => setSelectedHostId(hostId)
    if (navigation) {
      navigation.navigate(update, hostId !== undefined)
    } else {
      update()
    }
  }

  useLayoutEffect(() => {
    if (!selectedHost) {
      releaseFocus.current?.()
      if (selectedHostId) {
        setSelectedHostId(undefined)
      }
    }
  }, [selectedHost?.id])

  useLayoutEffect(() => {
    if (
      navigation?.isDetailFocused === false &&
      selectedHostId
    ) {
      setSelectedHostId(undefined)
    }
  }, [navigation?.isDetailFocused])

  useLayoutEffect(() => () => releaseFocus.current?.(), [])

  useLayoutEffect(() => {
    if (!isVisible && selectedHostId) {
      setSelectedHostId(undefined)
    }
  }, [isVisible])

  if (selectedHost) {
    const selectedEvaluated = evaluated.byHostId[
      selectedHost.id
    ] ?? {
      hostId: selectedHost.id,
      level: "none",
      issues: [],
    }
    return (
      <ServerFocusView
        host={selectedHost}
        // Only hosts with a problem are one tap apart; the rest are under "Back".
        alertingHosts={data.hosts.filter(
          (host) =>
            evaluated.byHostId[host.id]?.issues.length,
        )}
        evaluated={selectedEvaluated}
        thresholds={thresholds}
        onSelectHost={selectHost}
        onBack={() => selectHost(undefined)}
      />
    )
  }

  if (isAlertsMode) {
    return (
      <ServerAlertsPanel
        hosts={data.hosts}
        issues={evaluated.issues}
        isWatchIncluded={isWatchIncluded}
        isInteractive={properties.isInteractive}
        onSelectHost={selectHost}
        onAcknowledge={onAcknowledge}
      />
    )
  }

  if (data.hosts.length === 0) {
    return (
      <div class="platform-empty">
        <h2>No servers reporting</h2>
        <p>
          Publish a servers.v1 snapshot to show host health.
        </p>
      </div>
    )
  }

  const groupNames = data.hosts.reduce<string[]>(
    (names, host) =>
      names.includes(host.group)
        ? names
        : names.concat(host.group),
    [],
  )
  const infoAlertTotal = data.hosts.reduce(
    (total, host) => total + (host.alerts?.info ?? 0),
    0,
  )
  const hasAnyCoreStrip = data.hosts.some(
    (host) => (host.cpu?.coreThreads?.length ?? 0) > 0,
  )

  return (
    <div class="servers-view" data-mode="overview">
      {evaluated.issues.length > 0 ? (
        <div class="servers-attention-strip">
          {evaluated.issues.map((issue, index) =>
            properties.isInteractive ? (
              <button
                key={`${issue.hostId}-${issue.category}-${index}`}
                type="button"
                class="servers-attention-item"
                data-level={issue.level}
                onClick={() => selectHost(issue.hostId)}
              >
                <StatusPill level={issue.level} />
                <strong>{issue.summary}</strong>
                <span class="servers-attention-detail">
                  {issue.detail}
                </span>
              </button>
            ) : (
              <div
                key={`${issue.hostId}-${issue.category}-${index}`}
                class="servers-attention-item"
                data-level={issue.level}
              >
                <StatusPill level={issue.level} />
                <strong>{issue.summary}</strong>
                <span class="servers-attention-detail">
                  {issue.detail}
                </span>
              </div>
            ),
          )}
        </div>
      ) : (
        <div class="servers-all-clear">
          <Icon path={ICON_PATHS.check} size="14px" />
          <span>
            Nothing needs attention.
            {infoAlertTotal > 0
              ? ` ${infoAlertTotal} Info alert${infoAlertTotal === 1 ? "" : "s"} across reporting hosts.`
              : ""}
          </span>
        </div>
      )}

      {groupNames.map((groupName) => {
        const groupHosts = data.hosts.filter(
          (host) => host.group === groupName,
        )
        const groupSubtitle = groupHosts.find(
          (host) => host.groupSubtitle,
        )?.groupSubtitle
        const isCompactGroup = groupHosts.every(
          (host) => host.presentation === "compact-row",
        )
        if (isCompactGroup) {
          const sharedReason = groupHosts.every(
            (host) => host.isNotReporting === true,
          )
            ? groupHosts[0]?.notReportingReason
            : undefined
          return (
            <section
              key={groupName}
              class="servers-group"
              aria-label={groupName}
            >
              <div class="servers-group-head">
                <h3>{groupName}</h3>
                {groupSubtitle ? (
                  <span>{groupSubtitle}</span>
                ) : null}
              </div>
              <div class="servers-compact-table-wrap">
                <table class="servers-compact-table">
                  <thead>
                    <tr>
                      <th>Host</th>
                      <th>Status</th>
                      <th class="servers-num">CPU load</th>
                      <th class="servers-num">Memory</th>
                      <th class="servers-num">Disk</th>
                      <th class="servers-num">Temp</th>
                      <th>Power supply</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupHosts.map((host) => {
                      const hostEvaluated = evaluated
                        .byHostId[host.id] ?? {
                        hostId: host.id,
                        level: "none",
                        issues: [],
                      }
                      const memoryPercent =
                        getServiceMemoryPercent(host.memory)
                      return (
                        <tr
                          key={host.id}
                          class="servers-compact-row"
                          data-interactive={String(
                            properties.isInteractive,
                          )}
                          onClick={
                            properties.isInteractive
                              ? () => selectHost(host.id)
                              : undefined
                          }
                        >
                          <td>
                            {properties.isInteractive ? (
                              <button
                                type="button"
                                class="servers-compact-name-button"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  selectHost(host.id)
                                }}
                              >
                                {host.name}
                              </button>
                            ) : (
                              host.name
                            )}
                          </td>
                          <td>
                            <StatusPill
                              host={host}
                              level={hostEvaluated.level}
                            />
                          </td>
                          <td class="servers-num">
                            {host.cpu?.load15 !==
                              undefined && host.cores
                              ? `${(host.cpu.load15 / host.cores).toFixed(2)}/core`
                              : "—"}
                          </td>
                          <td class="servers-num">
                            {memoryPercent !== undefined
                              ? `${Math.round(memoryPercent)}%`
                              : "—"}
                          </td>
                          <td class="servers-num">
                            {host.diskPercent !== undefined
                              ? `${Math.round(host.diskPercent)}%`
                              : "—"}
                          </td>
                          <td class="servers-num">
                            {host.temperatureC !== undefined
                              ? `${Math.round(host.temperatureC)} °C`
                              : "—"}
                          </td>
                          <td>
                            {host.isOffline === true
                              ? "—"
                              : host.hasUnderVoltage
                                ? "Under-voltage"
                                : host.hasRecentThrottle
                                  ? "Throttled"
                                  : host.isNotReporting ||
                                      (host.hasUnderVoltage ===
                                        undefined &&
                                        host.hasRecentThrottle ===
                                          undefined)
                                    ? "—"
                                    : "OK"}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {sharedReason ? (
                <p class="servers-card-note">
                  {sharedReason}
                </p>
              ) : null}
            </section>
          )
        }
        return (
          <section
            key={groupName}
            class="servers-group"
            aria-label={groupName}
          >
            <div class="servers-group-head">
              <h3>{groupName}</h3>
              {groupSubtitle ? (
                <span>{groupSubtitle}</span>
              ) : null}
            </div>
            <div class="servers-card-grid">
              {groupHosts.map((host) => (
                <HostCard
                  key={host.id}
                  host={host}
                  evaluated={
                    evaluated.byHostId[host.id] ?? {
                      hostId: host.id,
                      level: "none",
                      issues: [],
                    }
                  }
                  thresholds={thresholds}
                  now={now}
                  isInteractive={properties.isInteractive}
                  onSelect={() => selectHost(host.id)}
                />
              ))}
            </div>
          </section>
        )
      })}

      {hasAnyCoreStrip ? <CoreLegend /> : null}
    </div>
  )
}
