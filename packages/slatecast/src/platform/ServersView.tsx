import type { ContractData } from "@castkit/sdk/contracts"
import {
  type EvaluatedServerHost,
  evaluateServers,
  getServiceMemoryPercent,
  hasMemoryServiceSplit,
  readServerThresholds,
  type ServerHealthIssue,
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
import "./serversView.css"

type ServersData = ContractData["servers.v1"]
type ServerHost = ServersData["hosts"][number]

const MAX_COMPACT_ALERT_ROWS = 4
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

const AlertLevelPill = ({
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

const LoadHistoryChart = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const history = host.cpu?.loadHistory
  if (!history || history.length < 2) {
    return null
  }
  const hasSmt = host.hasSmt === true
  const watchLine = thresholds.loadWatchPerCore
  const attentionLine = hasSmt
    ? thresholds.loadAttentionPerThread * 2
    : thresholds.loadAttentionPerThread
  const maxLoad = history.reduce(
    (highest, point) =>
      Math.max(highest, point.loadPerCore),
    attentionLine + 0.5,
  )
  const yMaximum = Math.max(
    attentionLine + 0.5,
    Math.ceil(maxLoad * 2) / 2,
  )
  const width = 900
  const height = 190
  const left = 40
  const right = 26
  const top = 12
  const bottom = 24
  const xFor = (index: number) =>
    left +
    (index / (history.length - 1)) * (width - left - right)
  const yFor = (value: number) =>
    top + (1 - value / yMaximum) * (height - top - bottom)
  const polylinePoints = history
    .map(
      (point, index) =>
        `${xFor(index)},${yFor(point.loadPerCore)}`,
    )
    .join(" ")
  const gridTicks = Array.from(
    { length: Math.floor(yMaximum) + 1 },
    (_, tick) => tick,
  )
  const labelIndices =
    history.length <= 7
      ? history.map((_, index) => index)
      : Array.from(
          new Set([
            0,
            Math.round((history.length - 1) * 0.25),
            Math.round((history.length - 1) * 0.5),
            Math.round((history.length - 1) * 0.75),
            history.length - 1,
          ]),
        )
  const formatThreshold = (value: number) => {
    const rounded = Number(value.toFixed(2))
    return Number.isInteger(rounded)
      ? rounded.toFixed(1)
      : String(rounded)
  }
  const attentionY = yFor(attentionLine)
  const attentionLabelY = Math.max(top + 11, attentionY - 6)
  const watchY = yFor(watchLine)
  const watchLabelY =
    watchY + 14 > height - bottom - 4
      ? Math.max(top + 11, watchY - 6)
      : watchY + 14
  const isWatchLabelNearAttention =
    Math.abs(watchLabelY - attentionLabelY) < 14
  return (
    <div class="servers-focus-panel">
      <div class="servers-focus-panel-head">
        <h4>CPU load per core</h4>
        {host.cpu?.loadHistoryLabel ? (
          <span>{host.cpu.loadHistoryLabel}</span>
        ) : null}
      </div>
      <div class="servers-chart">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${host.name} CPU load per core history`}
        >
          {gridTicks.map((tick) => (
            <g key={`tick-${tick}`}>
              <line
                x1={left}
                x2={width - right}
                y1={yFor(tick)}
                y2={yFor(tick)}
                stroke="var(--color-border-subtle)"
              />
              <text
                x={left - 8}
                y={yFor(tick) + 4}
                fill="var(--fg-dim)"
                font-size="11"
                text-anchor="end"
              >
                {tick}
              </text>
            </g>
          ))}
          {watchLine > 0 && watchLine < attentionLine ? (
            <>
              <line
                x1={left}
                x2={width - right}
                y1={watchY}
                y2={watchY}
                stroke="var(--color-intent-warning-solid)"
                stroke-dasharray="5 4"
                stroke-width="1.5"
              />
              <text
                x={
                  isWatchLabelNearAttention
                    ? width - right - 8
                    : left + 8
                }
                y={watchLabelY}
                fill="var(--color-intent-warning-content)"
                font-size="11"
                text-anchor={
                  isWatchLabelNearAttention
                    ? "end"
                    : "start"
                }
              >
                {formatThreshold(watchLine)} per core: Watch
              </text>
            </>
          ) : null}
          <line
            x1={left}
            x2={width - right}
            y1={attentionY}
            y2={attentionY}
            stroke="var(--color-intent-danger-solid)"
            stroke-dasharray="5 4"
            stroke-width="1.5"
          />
          <text
            x={left + 8}
            y={attentionLabelY}
            fill="var(--color-intent-danger-content)"
            font-size="11"
          >
            {hasSmt
              ? `${formatThreshold(attentionLine)} per core = ${formatThreshold(thresholds.loadAttentionPerThread)} per thread: Attention`
              : `${formatThreshold(attentionLine)} per core: Attention`}
          </text>
          <polyline
            points={polylinePoints}
            fill="none"
            stroke="var(--accent)"
            stroke-width="2"
          />
          {labelIndices.map((index) => (
            <text
              key={`time-${index}`}
              x={xFor(index)}
              y={height - 6}
              fill="var(--fg-dim)"
              font-size="11"
              text-anchor="middle"
            >
              {history[index]?.time}
            </text>
          ))}
        </svg>
      </div>
    </div>
  )
}

const HostFocusView = ({
  host,
  hosts,
  evaluated,
  thresholds,
  now,
  backLabel,
  onSelectHost,
  onBack,
}: {
  host: ServerHost
  hosts: ServerHost[]
  evaluated: EvaluatedServerHost
  thresholds: ServerHealthThresholds
  now: number
  backLabel: string
  onSelectHost: (hostId: string) => void
  onBack: () => void
}) => {
  const hasSmt = host.hasSmt === true
  const cores = host.cores
  const load15 = host.cpu?.load15
  const threads =
    cores !== undefined
      ? cores * (hasSmt ? 2 : 1)
      : undefined
  const cpuIssueLevel = evaluated.issues.find(
    (issue) => issue.category === "cpu",
  )?.level
  const cpuTempAttentionC =
    host.cpuTempAttentionC ?? thresholds.cpuTempAttentionC
  const cpuTempWatchC =
    host.cpuTempWatchC ?? thresholds.cpuTempWatchC
  const cpuTempIssueLevel =
    host.isOffline === true ||
    host.temperatureC === undefined
      ? undefined
      : host.temperatureC >= cpuTempAttentionC
        ? "attention"
        : host.temperatureC >= cpuTempWatchC
          ? "watch"
          : undefined
  const age = formatAge({
    ageLabel: host.ageLabel,
    updatedAt: host.updatedAt,
    now,
    staleWatchMinutes: thresholds.staleWatchMinutes,
  })
  const powerAge = formatAge({
    ageLabel: host.power?.ageLabel,
    updatedAt: host.power?.updatedAt ?? host.updatedAt,
    now,
    staleWatchMinutes: thresholds.staleWatchMinutes,
  })
  const tempAge = formatAge({
    ageLabel: host.temperatureAgeLabel,
    updatedAt: host.updatedAt,
    now,
    staleWatchMinutes: thresholds.staleWatchMinutes,
  })
  const coreSummary = formatCoreText({
    host,
    busyThresholdPercent:
      thresholds.threadBusyThresholdPercent,
  })
  const tabHosts = hosts.filter(
    (candidate) =>
      candidate.presentation !== "compact-row" ||
      candidate.id === host.id,
  )
  const memory = host.memory
  const memoryServicePercent =
    getServiceMemoryPercent(memory)
  const hasSplit = hasMemoryServiceSplit(memory)
  const hasPowerWatts =
    host.power?.watts !== undefined &&
    host.power.watts !== null
  return (
    <div class="servers-view" data-mode="focus">
      <div class="servers-focus-head">
        <button
          type="button"
          class="servers-back-button"
          onClick={onBack}
        >
          <Icon path={ICON_PATHS.chevronLeft} size="14px" />
          {backLabel}
        </button>
        <nav class="servers-tabs" aria-label="Switch host">
          {tabHosts.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              class="servers-tab"
              aria-pressed={candidate.id === host.id}
              onClick={() => onSelectHost(candidate.id)}
            >
              {candidate.name}
            </button>
          ))}
        </nav>
      </div>

      <div class="servers-host-head">
        <div>
          <h3 class="servers-host-name">{host.name}</h3>
          <p class="servers-host-sub">
            {[
              host.os,
              host.cpuName
                ? `${host.cpuName}${cores ? `, ${cores} cores${hasSmt ? ` / ${cores * 2} threads` : ""}` : ""}`
                : undefined,
              host.uptimeText,
              host.modeText,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <StatusPill host={host} level={evaluated.level} />
      </div>

      {evaluated.issues.length > 0 ? (
        <div class="servers-attention-strip">
          {evaluated.issues.map((issue, index) => (
            <div
              key={`${issue.category}-${index}`}
              class="servers-attention-item"
              data-level={issue.level}
            >
              <StatusPill level={issue.level} />
              <strong>{issue.summary}</strong>
              <span class="servers-attention-detail">
                {issue.detail}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div class="servers-focus-hero">
        {load15 !== undefined &&
        cores !== undefined &&
        threads !== undefined ? (
          <div
            class="servers-stat-tile"
            data-level={cpuIssueLevel}
          >
            <div class="servers-stat-title">
              CPU load (15 min)
            </div>
            <div class="servers-stat-value">
              {(load15 / cores).toFixed(2)}
              <small>per core</small>
            </div>
            <div class="servers-stat-sub">
              {load15.toFixed(2)} total ·{" "}
              {(load15 / threads).toFixed(2)} per thread
              {age ? (
                <>
                  {" "}
                  <span
                    class="servers-age"
                    data-stale={String(age.isStale)}
                  >
                    {age.text}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {host.cpu?.busyPercent !== undefined ? (
          <div class="servers-stat-tile">
            <div class="servers-stat-title">CPU busy</div>
            <div class="servers-stat-value">
              {host.cpu.busyPercent.toFixed(1)}
              <small>%</small>
            </div>
            <div class="servers-stat-sub">
              Average of all threads; does not decide
              attention
            </div>
          </div>
        ) : null}

        {host.power ? (
          <div class="servers-stat-tile">
            <div class="servers-stat-title">Power</div>
            <div class="servers-stat-value">
              {hasPowerWatts &&
              host.power.watts !== undefined &&
              host.power.watts !== null ? (
                <>
                  {Math.round(host.power.watts)}
                  <small>
                    W
                    {host.power.isEstimated
                      ? " est."
                      : host.power.methodLabel
                        ? ` ${host.power.methodLabel}`
                        : ""}
                  </small>
                </>
              ) : (
                <small>
                  {host.power.isEstimated
                    ? "est., planned"
                    : "not measured"}
                </small>
              )}
            </div>
            <div class="servers-stat-sub">
              {host.power.note ??
                (host.power.isEstimated
                  ? "Estimated until a power meter replaces it"
                  : host.power.methodLabel ||
                    "Measured power draw")}
              {hasPowerWatts && powerAge ? (
                <>
                  {" "}
                  <span
                    class="servers-age"
                    data-stale={String(powerAge.isStale)}
                  >
                    {powerAge.text}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {host.temperatureC !== undefined ? (
          <div
            class="servers-stat-tile"
            data-level={cpuTempIssueLevel}
          >
            <div class="servers-stat-title">
              CPU temperature
            </div>
            <div class="servers-stat-value">
              {Math.round(host.temperatureC)}
              <small>°C</small>
            </div>
            <div class="servers-stat-sub">
              {tempAge ? (
                <span
                  class="servers-age"
                  data-stale={String(tempAge.isStale)}
                >
                  {tempAge.text}
                </span>
              ) : (
                "Measured temperature"
              )}
            </div>
          </div>
        ) : null}

        {host.alerts ? (
          <div
            class="servers-stat-tile"
            data-level={
              host.alerts.critical > 0
                ? "attention"
                : host.alerts.warning > 0
                  ? "watch"
                  : undefined
            }
          >
            <div class="servers-stat-title">
              System alerts
            </div>
            <div class="servers-stat-value">
              {host.alerts.critical + host.alerts.warning}
              <small>need attention</small>
            </div>
            <div class="servers-stat-sub">
              {host.alerts.info} Info alert
              {host.alerts.info === 1 ? "" : "s"}
            </div>
          </div>
        ) : null}
      </div>

      {host.cpu?.coreThreads &&
      host.cpu.coreThreads.length > 0 ? (
        <div class="servers-focus-panel">
          <div class="servers-focus-panel-head">
            <h4>Threads on each physical core</h4>
            <span>
              {host.cpu.isCoreMapSimulated
                ? "simulated map · point at a cell for its busy %"
                : "point at a cell for its busy %"}
            </span>
          </div>
          {coreSummary ? (
            <p class="servers-card-note">{coreSummary}</p>
          ) : null}
          <CoreThreadStrip
            host={host}
            busyThresholdPercent={
              thresholds.threadBusyThresholdPercent
            }
            isLarge
          />
          <CoreLegend />
        </div>
      ) : null}

      {(host.pools && host.pools.length > 0) || memory ? (
        <div class="servers-focus-columns">
          {host.pools && host.pools.length > 0 ? (
            <div class="servers-focus-panel">
              <div class="servers-focus-panel-head">
                <h4>Pools</h4>
                <span>
                  tick at{" "}
                  {thresholds.storageAttentionPercent}% =
                  attention
                  {host.poolsAgeLabel
                    ? ` · ${host.poolsAgeLabel}`
                    : ""}
                </span>
              </div>
              {host.pools.map((pool) => {
                const trimmedStatus =
                  pool.statusText?.trim()
                const isPoolUnhealthy =
                  pool.isHealthy === false ||
                  (trimmedStatus !== undefined &&
                    trimmedStatus !== "" &&
                    trimmedStatus.toUpperCase() !==
                      "ONLINE") ||
                  (pool.diskErrors ?? 0) > 0
                const intent =
                  isPoolUnhealthy ||
                  pool.usedPercent >=
                    thresholds.storageAttentionPercent
                    ? "attention"
                    : pool.isScrubOverdue === true ||
                        pool.usedPercent >=
                          thresholds.storageWatchPercent
                      ? "watch"
                      : undefined
                const healthSuffix = isPoolUnhealthy
                  ? (pool.diskErrors ?? 0) > 0
                    ? `${pool.diskErrors} disk errors`
                    : trimmedStatus || "degraded"
                  : pool.isScrubOverdue === true
                    ? "scrub overdue"
                    : undefined
                return (
                  <div
                    key={pool.name}
                    class="servers-pool-row"
                  >
                    <strong>{pool.name}</strong>
                    <div class="servers-bar">
                      <div
                        class="servers-bar-fill"
                        data-intent={intent}
                        style={{
                          inlineSize: `${Math.min(100, pool.usedPercent)}%`,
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
                      <strong>
                        {Math.round(pool.usedPercent)}%
                      </strong>
                      {pool.detailText
                        ? ` · ${pool.detailText}`
                        : ""}
                      {healthSuffix
                        ? ` · ${healthSuffix}`
                        : ""}
                    </span>
                  </div>
                )
              })}
            </div>
          ) : null}

          {memory ? (
            <div class="servers-focus-panel">
              <div class="servers-focus-panel-head">
                <h4>Memory</h4>
                <span>
                  {[
                    memory.totalGiB !== undefined
                      ? `${memory.totalGiB} GiB`
                      : undefined,
                    memory.label,
                    memory.ageLabel,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {hasSplit &&
              memory.totalGiB !== undefined &&
              memory.servicesGiB !== undefined ? (
                <>
                  <div class="servers-memory-stack">
                    <span
                      class="servers-memory-stack-segment"
                      style={{
                        flexGrow: memory.servicesGiB,
                        background:
                          "var(--color-intent-warning-solid)",
                      }}
                    />
                    {(memory.cacheGiB ?? 0) > 0 ? (
                      <span
                        class="servers-memory-stack-segment"
                        style={{
                          flexGrow: memory.cacheGiB,
                          background:
                            "var(--accent-content)",
                        }}
                      />
                    ) : null}
                    {(memory.freeGiB ?? 0) > 0 ? (
                      <span
                        class="servers-memory-stack-segment"
                        style={{
                          flexGrow: memory.freeGiB,
                          background: "var(--accent)",
                        }}
                      />
                    ) : null}
                  </div>
                  <div class="servers-legend">
                    <span class="servers-legend-item">
                      <i
                        class="servers-swatch"
                        data-kind="memory-services"
                      />
                      Services {memory.servicesGiB} GiB (
                      {Math.round(
                        memoryServicePercent ?? 0,
                      )}
                      %)
                    </span>
                    {(memory.cacheGiB ?? 0) > 0 ? (
                      <span class="servers-legend-item">
                        <i
                          class="servers-swatch"
                          data-kind="memory-cache"
                        />
                        Cache {memory.cacheGiB} GiB
                        (reclaimable)
                      </span>
                    ) : null}
                    {memory.freeGiB !== undefined ? (
                      <span class="servers-legend-item">
                        <i
                          class="servers-swatch"
                          data-kind="memory-free"
                        />
                        Free {memory.freeGiB} GiB
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <div class="servers-bar">
                    <div
                      class="servers-bar-fill"
                      data-intent={
                        (memory.swapUsedGiB ?? 0) > 0
                          ? "attention"
                          : undefined
                      }
                      style={{
                        inlineSize: `${Math.min(100, memoryServicePercent ?? 0)}%`,
                      }}
                    />
                  </div>
                  <p class="servers-card-note">
                    {Math.round(memoryServicePercent ?? 0)}%
                    used. Service and cache split requires a
                    live breakdown.
                  </p>
                </>
              )}
              {(memory.swapUsedGiB ?? 0) > 0 ? (
                <p class="servers-card-note">
                  Swap in use:{" "}
                  {memory.swapUsedGiB?.toFixed(1)} GiB
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <LoadHistoryChart
        host={host}
        thresholds={thresholds}
      />

      {host.alerts?.items &&
      host.alerts.items.length > 0 ? (
        <div class="servers-focus-panel">
          <div class="servers-focus-panel-head">
            <h4>Alerts</h4>
            <span>{host.alerts.items.length} listed</span>
          </div>
          <ul class="servers-alert-list">
            {host.alerts.items.map((item, index) => (
              <li key={`${item.level}-${index}`}>
                <AlertLevelPill level={item.level} />
                <span>{item.message}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {host.notReportingReason ? (
        <div class="servers-focus-panel">
          <div class="servers-focus-panel-head">
            <h4>Reporting notes</h4>
          </div>
          <p class="servers-card-note">
            {host.notReportingReason}
          </p>
        </div>
      ) : null}
    </div>
  )
}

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

const CompactAlertsPanel = ({
  issues,
  isWatchIncluded,
  isInteractive,
  onSelectHost,
}: {
  issues: ServerHealthIssue[]
  isWatchIncluded: boolean
  isInteractive: boolean
  onSelectHost: (hostId: string) => void
}) => {
  const attentionIssues = issues.filter(
    (issue) => issue.level === "attention",
  )
  const visibleIssues = (
    isWatchIncluded ? issues : attentionIssues
  ).slice(0, MAX_COMPACT_ALERT_ROWS)
  const hiddenCount =
    (isWatchIncluded
      ? issues.length
      : attentionIssues.length) - visibleIssues.length
  if (visibleIssues.length === 0) {
    return (
      <div class="servers-all-clear">
        <Icon path={ICON_PATHS.check} size="14px" />
        All reporting servers OK
      </div>
    )
  }
  return (
    <div class="servers-alerts-card">
      <div class="servers-alerts-head">
        <StatusPill
          level={
            attentionIssues.length > 0
              ? "attention"
              : "watch"
          }
        />
        <Icon path={ICON_PATHS.server} size="15px" />
        <span>Servers</span>
      </div>
      {visibleIssues.map((issue, index) => {
        const content = (
          <>
            <span
              class="servers-alerts-dot"
              data-level={issue.level}
            >
              <Icon
                path={
                  issue.level === "attention"
                    ? ICON_PATHS.alertCircle
                    : ICON_PATHS.alertTriangle
                }
                size="12px"
              />
            </span>
            <span class="servers-alerts-copy">
              <span class="servers-alerts-summary">
                {issue.summary}
              </span>
              <span class="servers-alerts-why">
                {issue.detail}
              </span>
            </span>
            {issue.ageLabel ? (
              <span class="servers-age">
                {issue.ageLabel}
              </span>
            ) : null}
          </>
        )
        return isInteractive ? (
          <button
            key={`${issue.hostId}-${issue.category}-${index}`}
            type="button"
            class="servers-alerts-row"
            onClick={() => onSelectHost(issue.hostId)}
          >
            {content}
          </button>
        ) : (
          <div
            key={`${issue.hostId}-${issue.category}-${index}`}
            class="servers-alerts-row"
          >
            {content}
          </div>
        )
      })}
      {hiddenCount > 0 ? (
        <p class="servers-alerts-more">
          +{hiddenCount} more issue
          {hiddenCount === 1 ? "" : "s"}
        </p>
      ) : null}
    </div>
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
}: {
  data: ServersData
  settings: Record<string, unknown>
  now: number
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
      <HostFocusView
        host={selectedHost}
        hosts={data.hosts}
        evaluated={selectedEvaluated}
        thresholds={thresholds}
        now={now}
        backLabel={isAlertsMode ? "Alerts" : "All servers"}
        onSelectHost={selectHost}
        onBack={() => selectHost(undefined)}
      />
    )
  }

  if (isAlertsMode) {
    return (
      <CompactAlertsPanel
        issues={evaluated.issues}
        isWatchIncluded={isWatchIncluded}
        isInteractive={properties.isInteractive}
        onSelectHost={selectHost}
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
                                  : host.isNotReporting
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
