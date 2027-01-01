import { expect, test } from "vitest"
import { getPrinterTileTitles } from "./PrinterTile.tsx"

const titles = (...jobNames: string[]) =>
  getPrinterTileTitles(
    jobNames.map((jobName, index) => ({
      jobName,
      name: `Printer ${index + 1}`,
    })),
  )

test("parts of one project show only the words that differ", () => {
  expect(
    titles(
      "Office_Vertical_Display_Back_Cover",
      "Office_Vertical_Display_Stand",
    ),
  ).toEqual(["Back Cover", "Stand"])
})

test("a name that is the whole shared start keeps its last word", () => {
  expect(
    titles(
      "Office_Vertical_Display",
      "Office_Vertical_Display_Stand",
    ),
  ).toEqual(["Display", "Display Stand"])
})

test("one printer, equal jobs, and short shared words keep the full title", () => {
  expect(titles("Office_Vertical_Display")).toEqual([
    "Office Vertical Display",
  ])
  expect(
    titles(
      "Office_Vertical_Stand",
      "Office_Vertical_Stand",
    ),
  ).toEqual([
    "Office Vertical Stand",
    "Office Vertical Stand",
  ])
  expect(titles("The_Lamp", "The_Box")).toEqual([
    "The Lamp",
    "The Box",
  ])
})
