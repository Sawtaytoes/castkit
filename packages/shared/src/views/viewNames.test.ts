import { describe, expect, test } from "vitest"
import {
  getIsLossyEncodableView,
  getIsPhotoView,
  getIsTextOnlyView,
  VIEW_NAMES,
} from "./viewNames.ts"

describe("photo view classifications", () => {
  test("Photo Frame (Agenda) participates in photo rotation", () => {
    expect(getIsPhotoView("Photo Frame (Agenda)")).toBe(
      true,
    )
  })

  test("Photo Frame (Agenda) stays lossless because it also carries text", () => {
    expect(
      getIsLossyEncodableView("Photo Frame (Agenda)"),
    ).toBe(false)
    expect(
      getIsLossyEncodableView("Photo Frame (Fill)"),
    ).toBe(true)
  })
})

describe("text-only view classification", () => {
  test("classifies clock and agenda views as text-only and leaves photo/artwork views dithered", () => {
    const textOnly = VIEW_NAMES.filter((name) =>
      getIsTextOnlyView(name),
    )
    expect(textOnly).toEqual([
      "Clock",
      "Clock (Weather)",
      "Clock (Agenda)",
      "Agenda",
    ])
    expect(
      getIsTextOnlyView("Now Playing (Dashboard)"),
    ).toBe(false)
    expect(getIsTextOnlyView("Now Playing (Poster)")).toBe(
      false,
    )
    expect(getIsTextOnlyView("Photo Frame (Agenda)")).toBe(
      false,
    )
  })
})
