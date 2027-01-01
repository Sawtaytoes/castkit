import type { ContractData } from "@castkit/sdk/contracts"
import { getActiveGpuHosts } from "@castkit/sdk/serverHealth"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import {
  getDisplayScale,
  useFittedUnit,
} from "./useFittedUnit.ts"
import "./serverLoad.css"

type GpuWork = NonNullable<
  ContractData["servers.v1"]["hosts"][number]["gpuWork"]
>
type Task = GpuWork["tasks"][number]
type Gpu = Task["runs"][number]["gpus"][number]

/** Below this width the task's name sits above its GPUs, not beside them. */
const GPU_WORK_WIDE_WIDTH = 440
/** From this width the title stands beside the lines too. */
const STRIP_WIDTH = 760
const DESIGN_WIDTHS = { strip: 964, wide: 464, narrow: 290 }

const getShape = (width: number) =>
  width >= STRIP_WIDTH
    ? "strip"
    : width >= GPU_WORK_WIDE_WIDTH
      ? "wide"
      : "narrow"

/** Three boxes fill the width; only a larger group makes them narrower. */
const MINIMUM_COLUMNS = 3
/** More separate jobs than this continue on a second row of boxes. */
const MAXIMUM_COLUMNS = 6
const MAX_TASKS = 4

const countGpus = (task: Task) =>
  task.runs.reduce(
    (total, run) => total + run.gpus.length,
    0,
  )

/** The tasks that get a line, largest first, and how their boxes are placed. */
export const selectGpuLines = (
  active: readonly { gpuWork: GpuWork }[],
) => {
  const allTasks = active
    .flatMap(({ gpuWork }) => gpuWork.tasks)
    .toSorted(
      (left, right) => countGpus(right) - countGpus(left),
    )
  const tasks = allTasks.slice(0, MAX_TASKS)
  const columns = Math.max(
    MINIMUM_COLUMNS,
    ...tasks.map((task) =>
      Math.max(
        Math.min(MAXIMUM_COLUMNS, countGpus(task)),
        // Linked GPUs always stay on one row.
        ...task.runs.map((run) => run.gpus.length),
      ),
    ),
  )
  return {
    allTasks,
    columns,
    lines: tasks.map((task) => ({
      task,
      // The same placement as the grid: a run that does not fit starts a row.
      rowCount: task.runs.reduce(
        ({ rows, used }, { gpus }) =>
          used + gpus.length > columns
            ? { rows: rows + 1, used: gpus.length }
            : { rows, used: used + gpus.length },
        { rows: 1, used: 0 },
      ).rows,
    })),
  }
}

/** The height the lines need at a width, both in design pixels. */
export const getGpuWorkHeight = ({
  rowCounts,
  width,
}: {
  /** How many rows of boxes each task has. */
  rowCounts: readonly number[]
  width: number
}) => {
  const count = rowCounts.length
  const extraRows = rowCounts.reduce(
    (total, rowCount) => total + rowCount - 1,
    0,
  )
  const shape = getShape(width)
  return shape === "strip"
    ? count * 36 + (count - 1) * 6 + extraRows * 36
    : 24 +
        count * (shape === "wide" ? 42 : 52) +
        extraRows * 32
}

const GpuBox = ({ gpu }: { gpu: Gpu }) => (
  <div class="gpu-box">
    <i
      style={{
        inlineSize: `${Math.min(100, gpu.busyPercent ?? 0)}%`,
      }}
    />
    <span>{gpu.name}</span>
    {gpu.busyPercent !== undefined ? (
      <b>{Math.round(gpu.busyPercent)}%</b>
    ) : null}
  </div>
)

const GpuRuns = ({
  task,
  columns,
}: {
  task: Task
  columns: number
}) => (
  <div
    class="gpu-runs"
    style={{
      gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    }}
  >
    {task.runs.map((run, runIndex) =>
      run.gpus.length === 1 && run.gpus[0] ? (
        <GpuBox key={runIndex} gpu={run.gpus[0]} />
      ) : (
        <ul
          key={runIndex}
          class="gpu-linked"
          aria-label={`${run.gpus.length} GPUs work together`}
          style={{
            gridColumn: `span ${Math.min(columns, run.gpus.length)}`,
            gridTemplateColumns: `repeat(${run.gpus.length}, minmax(0, 1fr))`,
          }}
        >
          {run.gpus.map((gpu, index) => (
            <li key={gpu.name} class="gpu-link-cell">
              <GpuBox gpu={gpu} />
              {index > 0 ? (
                <span class="gpu-link">
                  <Icon path={ICON_PATHS.link} size="68%" />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ),
    )}
  </div>
)

const describeLinks = (task: Task) => {
  const largest = Math.max(
    ...task.runs.map((run) => run.gpus.length),
  )
  return [
    largest > 1 ? `${largest} linked` : undefined,
    task.runs.length > 1
      ? `${task.runs.length} separate`
      : undefined,
  ]
    .filter(Boolean)
    .join(", ")
}

/**
 * What the GPUs work on: one line for each task. GPUs that work together are
 * joined by a link; GPUs that each run their own job stand apart.
 */
export const GpuWorkView = ({
  data,
  now,
}: {
  data: ContractData["servers.v1"]
  now: number
}) => {
  const active = getActiveGpuHosts({ data, nowMs: now })
  const { allTasks, columns, lines } =
    selectGpuLines(active)
  const displayScale = getDisplayScale()
  const { element, width, unit } = useFittedUnit({
    getDesign: (size) => {
      const shape = getShape(size.width / displayScale)
      return {
        width: DESIGN_WIDTHS[shape],
        height: getGpuWorkHeight({
          rowCounts: lines.map(({ rowCount }) => rowCount),
          width: size.width / displayScale,
        }),
      }
    },
    maximum: 2.4,
  })
  const shape = getShape(width / displayScale)
  const totalCount = active.reduce(
    (total, { gpuWork }) => total + gpuWork.totalCount,
    0,
  )
  return (
    <div
      ref={element}
      class="server-fit gpu-work"
      data-shape={shape}
      style={{ "--u": `${unit}px` }}
    >
      <header>
        <b>{active[0]?.gpuWork.title ?? "GPU tests"}</b>
        <span class="server-dim">
          {allTasks.reduce(
            (total, task) => total + countGpus(task),
            0,
          )}{" "}
          of {totalCount} in use
          {allTasks.length > lines.length
            ? ` · +${allTasks.length - lines.length} more`
            : ""}
        </span>
      </header>
      <div class="gpu-lines">
        {lines.map(({ task, rowCount }) => (
          <section
            key={`${task.name}:${task.detail ?? ""}`}
            class="gpu-line"
            style={{ "--gpu-rows": rowCount }}
          >
            <div class="gpu-task">
              <div>
                <b>{task.name}</b>
                <span class="server-dim">
                  {task.detail}
                </span>
              </div>
              <span class="gpu-kind server-dim">
                {describeLinks(task)}
              </span>
            </div>
            <GpuRuns task={task} columns={columns} />
          </section>
        ))}
      </div>
    </div>
  )
}
