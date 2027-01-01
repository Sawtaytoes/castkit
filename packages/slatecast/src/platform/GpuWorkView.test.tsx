import {
  render,
  screen,
  within,
} from "@testing-library/preact"
import { expect, test } from "vitest"
import { createServerActivityData } from "./__fixtures__/serverActivity.ts"
import {
  GpuWorkView,
  getGpuWorkHeight,
  selectGpuLines,
} from "./GpuWorkView.tsx"

const nowMs = Date.parse("2026-12-31T22:00:00Z")

test("each task is one line: linked GPUs are one group and separate jobs are not", () => {
  render(
    <GpuWorkView
      data={createServerActivityData({ nowMs })}
      now={nowMs}
    />,
  )
  const lines = Array.from(
    document.querySelectorAll<HTMLElement>(".gpu-line"),
  )
  expect(
    lines.map(
      (line) => line.querySelector("b")?.textContent,
    ),
  ).toEqual(["Table rehearsal", "Web coding", "Printed H1"])
  const linked = screen.getByRole("list", {
    name: "3 GPUs work together",
  })
  expect(
    within(linked).getAllByRole("listitem"),
  ).toHaveLength(3)
  expect(linked.querySelectorAll(".gpu-link")).toHaveLength(
    2,
  )
  expect(
    lines[1]?.querySelectorAll(".gpu-box"),
  ).toHaveLength(2)
  expect(lines[1]?.querySelector(".gpu-link")).toBeNull()
  expect(screen.getByText(/6 of 7 in use/)).toBeVisible()
})

test("a box is filled as far as its GPU is busy", () => {
  render(
    <GpuWorkView
      data={createServerActivityData({ nowMs })}
      now={nowMs}
    />,
  )
  const box = screen
    .getByText("Sapphire")
    .closest<HTMLElement>(".gpu-box")
  expect(box?.querySelector("i")?.style.inlineSize).toBe(
    "34%",
  )
})

test("more separate jobs than columns get a second row and the height for it", () => {
  const gpuWork = {
    totalCount: 7,
    tasks: [
      {
        name: "Batch",
        runs: Array.from({ length: 7 }, (_, index) => ({
          gpus: [{ name: `GPU ${index + 1}` }],
        })),
      },
    ],
  }
  const { columns, lines } = selectGpuLines([{ gpuWork }])
  expect(columns).toBe(6)
  expect(lines[0]?.rowCount).toBe(2)
  expect(
    getGpuWorkHeight({ rowCounts: [2], width: 300 }),
  ).toBeGreaterThan(
    getGpuWorkHeight({ rowCounts: [1], width: 300 }),
  )
  const data = createServerActivityData({ nowMs })
  render(
    <div
      style={{
        display: "flex",
        width: "964px",
        height: "72px",
      }}
    >
      <GpuWorkView
        data={{
          hosts: data.hosts.map((host, index) =>
            index === 0 ? { ...host, gpuWork } : host,
          ),
        }}
        now={nowMs}
      />
    </div>,
  )
  const line = document
    .querySelector(".gpu-line")
    ?.getBoundingClientRect()
  for (const box of document.querySelectorAll(".gpu-box"))
    expect(
      box.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual((line?.bottom ?? 0) + 1)
})
