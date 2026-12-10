import type { PrinterFilamentAssignment } from "@castkit/shared/viewData/types"
import {
  fireEvent,
  render,
  screen,
} from "@testing-library/preact"
import { expect, test, vi } from "vitest"
import {
  FilamentControl,
  FilamentDetailsDialog,
} from "./FilamentDetails.tsx"
import "../styles.css"

const filaments: readonly PrinterFilamentAssignment[] = [
  {
    name: "PLA Basic",
    color: "#000000",
    location: "AMS 2, slot 4",
  },
  {
    name: "PLA Translucent",
    color: "#f74e02",
    rgba: "F74E0280",
    brand: "Sample Brand",
    colorName: "Orange",
    location: "AMS 1, slot 3 · Filament 7 · 1.8 g",
  },
  {
    name: "PLA",
    color: "#cc3377",
    rgba: "CC3377FF",
    extraColors: ["2288CCFF"],
    effectType: "dual-color",
    location: "AMS 1, slot 1",
  },
  { name: "PLA", location: "Filament 4 · 0.5 g" },
]

test("the dialog draws inventory transparency and color bands with readable product details", () => {
  document.documentElement.dataset.scheme = "dark"
  render(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Ornament"
      filaments={filaments}
      onClose={vi.fn()}
    />,
  )
  expect(
    screen.getByText("Orange PLA Translucent"),
  ).toBeVisible()
  expect(screen.getByText("Sample Brand")).toBeVisible()
  expect(
    screen.getByText("AMS 1, slot 3 · Filament 7 · 1.8 g"),
  ).toBeVisible()
  expect(screen.getByText("dual color")).toBeVisible()
  expect(
    screen.getByText(
      "AMS slot unavailable · Filament 4 · 0.5 g",
    ),
  ).toBeVisible()
  const orange = screen
    .getAllByRole("listitem")[1]
    ?.querySelector(".fss-swatch") as HTMLElement
  expect(
    getComputedStyle(orange).backgroundImage,
  ).toContain("repeating-conic-gradient")
  expect(
    getComputedStyle(orange, "::before").backgroundColor,
  ).toBe("rgba(247, 78, 2, 0.5)")
  const bands = screen
    .getAllByRole("listitem")[2]
    ?.querySelectorAll(".fss-band")
  expect(bands).toHaveLength(2)
  const unknown = screen
    .getAllByRole("listitem")[3]
    ?.querySelector(".fss-swatch") as HTMLElement
  expect(
    getComputedStyle(unknown).backgroundImage,
  ).toContain("repeating-linear-gradient")
})

test("the summary swatch follows the active AMS slot instead of the first archive filament", () => {
  render(
    <FilamentControl
      color="#f74e02"
      text="PLA Translucent · AMS 1 slot 3"
      filaments={filaments}
      isExpanded={false}
      onClick={vi.fn()}
    />,
  )
  const swatch = document.querySelector(
    ".printer-filament-button .fss-swatch",
  ) as HTMLElement
  expect(
    getComputedStyle(swatch).backgroundImage,
  ).toContain("repeating-conic-gradient")
  expect(
    getComputedStyle(swatch, "::before").backgroundColor,
  ).toBe("rgba(247, 78, 2, 0.5)")
})

const LONG_SUMMARY =
  "Glass Fiber Reinforced High Temperature Polycarbonate · AMS 1, slot 1"

test("the dialog shows the feed summary when per-slot details do not cover it and hides duplicates", () => {
  const { rerender } = render(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Bracket"
      filaments={undefined}
      summary={LONG_SUMMARY}
      onClose={vi.fn()}
    />,
  )
  expect(screen.getByText(LONG_SUMMARY)).toBeVisible()

  rerender(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Bracket"
      filaments={filaments}
      summary="PLA Basic · AMS 2 slot 4"
      onClose={vi.fn()}
    />,
  )
  expect(
    document.querySelector(".filament-details-summary"),
  ).toBeNull()

  rerender(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Bracket"
      filaments={filaments}
      summary="PLA Basic · AMS 1, slot 1"
      onClose={vi.fn()}
    />,
  )
  expect(
    document.querySelector(".filament-details-summary"),
  ).toHaveTextContent("PLA Basic · AMS 1, slot 1")
})

test("the dialog applies the feed active color only when a single slot matches the summary", () => {
  const { rerender } = render(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Vase"
      filaments={[
        { name: "PLA", location: "AMS 1 slot 1" },
        { name: "PETG", location: "AMS 1 slot 2" },
      ]}
      summary="PLA · AMS 1 slot 1"
      activeColor="#eb3f17"
      onClose={vi.fn()}
    />,
  )
  const swatches = Array.from(
    document.querySelectorAll<HTMLElement>(
      ".filament-details-swatch .fss-swatch",
    ),
  )
  expect(
    swatches[0]?.style.getPropertyValue("--c"),
  ).toMatch(/235,? 63,? 23|#eb3f17/i)
  expect(swatches[1]).toHaveClass("is-hatched")

  rerender(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Vase"
      filaments={[
        { name: "PLA Basic", location: "AMS 1 slot 1" },
        { name: "PLA Basic", location: "AMS 1 slot 2" },
      ]}
      summary="PLA Basic"
      activeColor="#eb3f17"
      onClose={vi.fn()}
    />,
  )
  const summary = document.querySelector(
    ".filament-details-summary",
  )
  expect(summary).toHaveTextContent("PLA Basic")
  expect(
    summary
      ?.querySelector<HTMLElement>(".fss-swatch")
      ?.style.getPropertyValue("--c"),
  ).toMatch(/235,? 63,? 23|#eb3f17/i)
})

test("a finger drag scrolls a long slot list without triggering Close", () => {
  const onClose = vi.fn()
  render(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Vase"
      filaments={Array.from({ length: 16 }, (_, index) => ({
        name: `PLA ${index + 1}`,
        location: `AMS ${Math.floor(index / 4) + 1} slot ${(index % 4) + 1}`,
      }))}
      onClose={onClose}
    />,
  )
  const box = screen.getByRole("dialog")
  box.style.cssText =
    "height:160px;max-height:160px;overflow:auto"
  const touch = (clientY: number) => ({
    pointerId: 3,
    pointerType: "touch",
    clientX: 100,
    clientY,
  })
  const closeButton = screen.getByRole("button", {
    name: "Close",
  })
  fireEvent.pointerDown(closeButton, touch(150))
  fireEvent.pointerMove(closeButton, touch(110))
  fireEvent.pointerMove(closeButton, touch(50))
  fireEvent.pointerUp(closeButton, touch(50))
  fireEvent.click(closeButton, { detail: 1 })

  expect(box.dataset.castkitScroll).toBe("true")
  expect(box.scrollTop).toBe(100)
  expect(onClose).not.toHaveBeenCalled()
})

test("only a primary press that starts and ends on the backdrop closes the dialog", () => {
  const onClose = vi.fn()
  render(
    <FilamentDetailsDialog
      printerName="Printer"
      jobName="Vase"
      filaments={filaments}
      onClose={onClose}
    />,
  )
  const box = screen.getByRole("dialog")
  const overlay = box.parentElement
  if (!overlay) {
    throw new Error("The dialog has no backdrop.")
  }
  const bounds = overlay.getBoundingClientRect()
  const mouse = {
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    clientX: bounds.left + 4,
    clientY: bounds.top + 4,
  }

  // Dragging from inside the dialog onto the backdrop does not close.
  fireEvent.pointerDown(box, mouse)
  fireEvent.pointerUp(overlay, mouse)
  fireEvent.click(overlay, { detail: 1 })
  expect(onClose).not.toHaveBeenCalled()

  // Right-click on the backdrop does not close.
  fireEvent.pointerDown(overlay, { ...mouse, button: 2 })
  fireEvent.pointerUp(overlay, { ...mouse, button: 2 })
  expect(onClose).not.toHaveBeenCalled()

  // Primary press-and-release on the backdrop closes once.
  fireEvent.pointerDown(overlay, mouse)
  fireEvent.pointerUp(overlay, mouse)
  fireEvent.click(overlay, { detail: 1 })
  expect(onClose).toHaveBeenCalledTimes(1)
})
