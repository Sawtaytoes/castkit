import {
  render,
  screen,
  within,
} from "@testing-library/preact"
import { expect, test } from "vitest"
import { createServerActivityData } from "./__fixtures__/serverActivity.ts"
import { GpuWorkView } from "./GpuWorkView.tsx"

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
