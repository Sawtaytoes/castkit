import type { ContractData } from "@castkit/sdk/contracts"
import { useElementSize } from "./useFittedUnit.ts"

export type ServerHost =
  ContractData["servers.v1"]["hosts"][number]

type CoreThread = NonNullable<
  NonNullable<ServerHost["cpu"]>["coreThreads"]
>[number]

/** Two blocks per core, so a wide CPU card keeps them near square. */
const WIDE_CORE_COLUMNS = 16
const TALL_CORE_COLUMNS = 8

/** How many tasks want to run, and how many the CPUs can run at once. */
export const getServerLoad = (host: ServerHost) => {
  const load = host.cpu?.load15
  if (load === undefined || host.cores === undefined)
    return undefined
  const capacity = host.cores * (host.hasSmt ? 2 : 1)
  const taskCount = Math.round(load)
  return {
    taskCount,
    capacity,
    extraCount: Math.max(0, taskCount - capacity),
    overPercent: Math.round((load / capacity - 1) * 100),
    isOver: load > capacity,
  }
}

/**
 * Each CPU chip with its own cores. A host that names no chips is one CPU. When
 * the cores do not match the chips, each chip still shows its own readings.
 */
export const getServerCpus = (host: ServerHost) => {
  const coreThreads = host.cpu?.coreThreads ?? []
  const packages = host.cpu?.packages ?? []
  const hasMatchingCores =
    packages.reduce(
      (total, item) => total + item.coreCount,
      0,
    ) === coreThreads.length
  if (packages.length)
    return packages.map((item, index) => {
      const start = packages
        .slice(0, index)
        .reduce(
          (total, earlier) => total + earlier.coreCount,
          0,
        )
      return {
        ...item,
        threads: hasMatchingCores
          ? coreThreads.slice(start, start + item.coreCount)
          : [],
      }
    })
  return coreThreads.length
    ? [
        {
          name: "CPU",
          coreCount: coreThreads.length,
          busyPercent: host.cpu?.busyPercent,
          temperatureC: host.temperatureC,
          memoryTotalGiB: undefined,
          memoryFreeGiB: undefined,
          threads: coreThreads,
        },
      ]
    : []
}

/** Whether any block is drawn, and so needs its colors explained. */
export const hasThreadBlocks = (host: ServerHost) =>
  host.hasSmt === true &&
  getServerCpus(host).some((cpu) => cpu.threads.length > 0)

type ServerCpu = ReturnType<typeof getServerCpus>[number]

export const LoadCount = ({
  host,
  hasCapacityText = false,
}: {
  host: ServerHost
  hasCapacityText?: boolean
}) => {
  const load = getServerLoad(host)
  if (!load) return null
  return (
    <div
      class="server-count"
      data-over={String(load.isOver)}
    >
      <div class="server-count-value">
        <strong>{load.taskCount}</strong>
        <span>tasks</span>
      </div>
      {hasCapacityText ? (
        <>
          <span class="server-dim">
            Room for {load.capacity}
          </span>
          {load.isOver ? (
            <b class="server-over">
              {load.overPercent}% over
            </b>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

/** The room the CPUs have, and the work that does not fit in it. */
export const CapacityBar = ({
  host,
}: {
  host: ServerHost
}) => {
  const load = getServerLoad(host)
  if (!load) return null
  const total = Math.max(load.taskCount, load.capacity)
  return (
    <div class="server-capacity">
      <div class="server-capacity-bar">
        <i
          data-kind="room"
          style={{
            flexGrow:
              Math.min(load.taskCount, load.capacity) /
              total,
          }}
        />
        {load.isOver ? (
          <i
            data-kind="over"
            style={{ flexGrow: load.extraCount / total }}
          />
        ) : (
          <i
            data-kind="free"
            style={{
              flexGrow:
                (load.capacity - load.taskCount) / total,
            }}
          />
        )}
      </div>
      <div class="server-capacity-text">
        <span class="server-dim">
          Room for {load.capacity}
        </span>
        {load.extraCount > 0 ? (
          <b class="server-over">
            {load.extraCount} too many
          </b>
        ) : null}
      </div>
    </div>
  )
}

/** The load of the last hours against the most work the CPUs can run at once. */
export const LoadChart = ({
  host,
  unit,
  isPlain = false,
}: {
  host: ServerHost
  unit: number
  /** Leave out the labels when the chart is only a small shape. */
  isPlain?: boolean
}) => {
  const { element, size } = useElementSize()
  const load = getServerLoad(host)
  const history = host.cpu?.loadHistory ?? []
  const values = history.map(
    (point) => point.loadPerCore * (host.cores ?? 0),
  )
  const capacity = load?.capacity ?? 0
  const font = 12.5 * unit
  const { width, height } = size
  const inset = isPlain
    ? {
        left: 0,
        right: 2 * unit,
        top: 3 * unit,
        bottom: 0,
      }
    : {
        left: font * 2.6,
        right: font * 0.7,
        top: font * 0.6,
        bottom: font * 1.7,
      }
  const maximum = Math.max(
    capacity * 1.25,
    ...values.map((value) => value * 1.08),
  )
  const plotWidth = width - inset.left - inset.right
  const plotHeight = height - inset.top - inset.bottom
  const xOf = (index: number) =>
    inset.left + (plotWidth * index) / (values.length - 1)
  const yOf = (value: number) =>
    inset.top + plotHeight * (1 - value / maximum)
  const line = values
    .map((value, index) => `${xOf(index)},${yOf(value)}`)
    .join(" ")
  const above = values
    .map(
      (value, index) =>
        `${xOf(index)},${yOf(Math.max(value, capacity))}`,
    )
    .join(" ")
  const labelCount = Math.min(
    values.length,
    Math.max(2, Math.floor(plotWidth / (font * 6.5))),
  )
  // Whole steps keep the labels evenly apart, so two never touch.
  const labelStep = Math.max(
    1,
    Math.ceil((values.length - 1) / (labelCount - 1)),
  )
  const labels = values.flatMap((_, index) =>
    index % labelStep === 0 ? [index] : [],
  )
  const ticks = [0, capacity, capacity * 2].filter(
    (tick) => tick <= maximum,
  )
  return (
    <div class="server-chart" ref={element}>
      {capacity === 0 ? null : values.length < 2 ? (
        isPlain ? null : (
          <p class="server-dim">
            The graph starts after the next reading.
          </p>
        )
      ) : plotWidth > 0 && plotHeight > 0 ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${host.name}: ${load?.taskCount} tasks want to run, and it can run ${capacity} at once`}
        >
          <rect
            class="server-chart-room"
            x={inset.left}
            y={yOf(capacity)}
            width={plotWidth}
            height={yOf(0) - yOf(capacity)}
          />
          <polygon
            class="server-chart-over"
            points={`${xOf(0)},${yOf(capacity)} ${above} ${xOf(values.length - 1)},${yOf(capacity)}`}
          />
          <line
            class="server-chart-limit"
            x1={inset.left}
            x2={inset.left + plotWidth}
            y1={yOf(capacity)}
            y2={yOf(capacity)}
            stroke-width={1.3 * unit}
          />
          <polyline
            class="server-chart-line"
            points={line}
            stroke-width={2 * unit}
          />
          <circle
            class="server-chart-now"
            cx={xOf(values.length - 1)}
            cy={yOf(values.at(-1) ?? 0)}
            r={(isPlain ? 3 : 4) * unit}
          />
          {isPlain ? null : (
            <g font-size={font * 0.92}>
              <text
                class="server-chart-note"
                x={inset.left + font * 0.6}
                y={yOf(capacity) + font * 1.25}
              >
                Most it can run at once: {capacity}
              </text>
              {ticks.map((tick) => (
                <text
                  key={tick}
                  x={inset.left - font * 0.45}
                  y={yOf(tick) + font * 0.33}
                  text-anchor="end"
                >
                  {tick}
                </text>
              ))}
              {labels.map((index) => (
                <text
                  key={index}
                  x={xOf(index)}
                  y={height - font * 0.3}
                  text-anchor={
                    index === 0
                      ? "start"
                      : index === values.length - 1
                        ? "end"
                        : "middle"
                  }
                >
                  {history[index]?.time}
                </text>
              ))}
            </g>
          )}
        </svg>
      ) : null}
    </div>
  )
}

const clampPercent = (value: number) =>
  Math.min(100, Math.max(0, value))

const CoreBlocks = ({
  threads,
  hasSmt,
  isTall,
  name,
}: {
  threads: CoreThread[]
  hasSmt: boolean
  isTall: boolean
  name: string
}) => (
  <div
    class="server-cores"
    data-tall={String(isTall)}
    role="img"
    aria-label={`${name}: how busy each core is`}
    style={{
      gridTemplateColumns: `repeat(${Math.min(threads.length, isTall ? TALL_CORE_COLUMNS : WIDE_CORE_COLUMNS)}, minmax(0, 1fr))`,
    }}
  >
    {threads.map((core, index) => (
      <span class="server-core" key={index}>
        <i>
          <b
            data-thread="primary"
            style={{
              blockSize: `${clampPercent(core.primaryPercent)}%`,
            }}
          />
        </i>
        {hasSmt ? (
          <i>
            <b
              data-thread="secondary"
              style={{
                blockSize: `${clampPercent(core.secondaryPercent ?? 0)}%`,
              }}
            />
          </i>
        ) : null}
      </span>
    ))}
  </div>
)

const CpuReadings = ({ cpu }: { cpu: ServerCpu }) => (
  <>
    {cpu.busyPercent !== undefined ? (
      <b>
        {Math.round(cpu.busyPercent)}%{" "}
        <small class="server-dim">busy</small>
      </b>
    ) : null}
    {cpu.temperatureC !== undefined ? (
      <b>{Math.round(cpu.temperatureC)}°C</b>
    ) : null}
  </>
)

/** One CPU chip: every core fills up as it gets busier. */
export const CpuCard = ({
  cpu,
  hasSmt,
  isTall = false,
  hasMemory = false,
}: {
  cpu: ServerCpu
  hasSmt: boolean
  isTall?: boolean
  hasMemory?: boolean
}) => {
  const usedPercent =
    cpu.memoryTotalGiB !== undefined &&
    cpu.memoryFreeGiB !== undefined
      ? clampPercent(
          (1 - cpu.memoryFreeGiB / cpu.memoryTotalGiB) *
            100,
        )
      : undefined
  return (
    <section class="server-card server-cpu">
      <header>
        <b>{cpu.name}</b>
        <span class="server-spacer" />
        <CpuReadings cpu={cpu} />
      </header>
      {cpu.threads.length ? (
        <CoreBlocks
          threads={cpu.threads}
          hasSmt={hasSmt}
          isTall={isTall}
          name={cpu.name}
        />
      ) : null}
      {hasMemory && usedPercent !== undefined ? (
        <div class="server-cpu-memory">
          <div>
            <span class="server-dim">
              Memory <b>{Math.round(usedPercent)}%</b>
            </span>
            <span class="server-dim">
              {Math.round(cpu.memoryFreeGiB ?? 0)} of{" "}
              {Math.round(cpu.memoryTotalGiB ?? 0)} GiB free
            </span>
          </div>
          <Meter percent={usedPercent} tone="memory" />
        </div>
      ) : null}
    </section>
  )
}

/** One CPU chip as a single line, for a small panel. */
export const CpuLine = ({ cpu }: { cpu: ServerCpu }) => (
  <div class="server-cpu-line">
    <b>{cpu.name}</b>
    <Meter percent={cpu.busyPercent ?? 0} tone="core" />
    <span>{Math.round(cpu.busyPercent ?? 0)}%</span>
    {cpu.temperatureC !== undefined ? (
      <b>{Math.round(cpu.temperatureC)}°C</b>
    ) : null}
  </div>
)

export const Meter = ({
  percent,
  tone,
}: {
  percent: number
  tone:
    | "core"
    | "memory"
    | "storage"
    | "watch"
    | "attention"
}) => (
  <div class="server-meter" data-tone={tone}>
    <i
      style={{ inlineSize: `${clampPercent(percent)}%` }}
    />
  </div>
)

export const ThreadLegend = () => (
  <span class="server-legend server-dim">
    <i data-thread="primary" />
    Core
    <i data-thread="secondary" />
    Second thread
  </span>
)
