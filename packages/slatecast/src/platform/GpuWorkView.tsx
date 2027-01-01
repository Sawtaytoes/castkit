import type { ContractData } from "@castkit/sdk/contracts"
import { getActiveGpuHosts } from "@castkit/sdk/serverHealth"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import { useFittedUnit } from "./useFittedUnit.ts"
import "./serverLoad.css"

type GpuWork = NonNullable<
  ContractData["servers.v1"]["hosts"][number]["gpuWork"]
>
type Task = GpuWork["tasks"][number]
type Gpu = Task["runs"][number]["gpus"][number]

/** Below this width the task's name sits above its GPUs, not beside them. */
export const GPU_WORK_WIDE_WIDTH = 440
/** Three boxes fill the width; only a larger group makes them narrower. */
const MINIMUM_COLUMNS = 3
const MAX_TASKS = 4

/** The height the lines need, in design pixels. */
export const getGpuWorkHeight = ({
  taskCount,
  width,
}: {
  taskCount: number
  width: number
}) => {
  const count = Math.min(taskCount, MAX_TASKS)
  return width >= 760
    ? count * 36 + (count - 1) * 6
    : width >= GPU_WORK_WIDE_WIDTH
      ? 24 + count * 42
      : 24 + count * 52
}

const countGpus = (task: Task) =>
  task.runs.reduce(
    (total, run) => total + run.gpus.length,
    0,
  )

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
  const allTasks = active
    .flatMap(({ gpuWork }) => gpuWork.tasks)
    .toSorted(
      (left, right) => countGpus(right) - countGpus(left),
    )
  const tasks = allTasks.slice(0, MAX_TASKS)
  const { element, width, unit } = useFittedUnit({
    getDesign: (size) => ({
      width:
        size.width >= 760
          ? 964
          : size.width >= GPU_WORK_WIDE_WIDTH
            ? 464
            : 290,
      height: getGpuWorkHeight({
        taskCount: tasks.length,
        width: size.width,
      }),
    }),
    maximum: 2.4,
  })
  const shape =
    width >= 760
      ? "strip"
      : width >= GPU_WORK_WIDE_WIDTH
        ? "wide"
        : "narrow"
  const columns = Math.max(
    MINIMUM_COLUMNS,
    ...tasks.map((task) =>
      Math.max(
        Math.min(6, countGpus(task)),
        ...task.runs.map((run) => run.gpus.length),
      ),
    ),
  )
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
          {allTasks.length > tasks.length
            ? ` · +${allTasks.length - tasks.length} more`
            : ""}
        </span>
      </header>
      <div class="gpu-lines">
        {tasks.map((task) => (
          <section
            key={`${task.name}:${task.detail ?? ""}`}
            class="gpu-line"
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
