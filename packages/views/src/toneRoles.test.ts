import { describe, expect, test } from "vitest"
import {
  buildGrayToneRoles,
  snapToNearestLevel,
  TONE_ROLES_BY_COLOR_MODE,
} from "./toneRoles.ts"

describe("snapToNearestLevel", () => {
  test("a target between two levels takes the nearer one", () => {
    expect(
      snapToNearestLevel({
        target: 153,
        levels: [0, 85, 144, 255],
      }),
    ).toBe(144)
  })

  test("an exact level is kept", () => {
    expect(
      snapToNearestLevel({
        target: 85,
        levels: [0, 85, 144, 255],
      }),
    ).toBe(85)
  })

  test("a tie goes to the darker level whatever the level order", () => {
    expect(
      snapToNearestLevel({ target: 50, levels: [100, 0] }),
    ).toBe(0)
  })

  test("a tie goes to the darker level", () => {
    expect(
      snapToNearestLevel({ target: 50, levels: [0, 100] }),
    ).toBe(0)
  })
})

describe("TONE_ROLES_BY_COLOR_MODE", () => {
  test("grayscale4 draws secondary text and labels at 85, rules at 144, and has no band", () => {
    expect(TONE_ROLES_BY_COLOR_MODE.grayscale4).toEqual({
      paper: "#FFFFFF",
      ink: "#000000",
      anchor: "#000000",
      label: "#555555",
      secondaryText: "#555555",
      rule: "#909090",
      band: null,
    })
  })

  test("grayscale draws secondary text at 85, rules at 153, and a band at 204", () => {
    expect(TONE_ROLES_BY_COLOR_MODE.grayscale).toEqual({
      paper: "#FFFFFF",
      ink: "#000000",
      anchor: "#000000",
      label: "#555555",
      secondaryText: "#555555",
      rule: "#999999",
      band: "#CCCCCC",
    })
  })

  test("monochrome draws every text role in ink and has no rule or band", () => {
    expect(TONE_ROLES_BY_COLOR_MODE.monochrome).toEqual({
      paper: "#FFFFFF",
      ink: "#000000",
      anchor: "#000000",
      label: "#000000",
      secondaryText: "#000000",
      rule: null,
      band: null,
    })
  })

  test("spectra6 keeps the accent blue on the anchor and the labels", () => {
    expect(TONE_ROLES_BY_COLOR_MODE.spectra6.anchor).toBe(
      "#1F1EAF",
    )
    expect(TONE_ROLES_BY_COLOR_MODE.spectra6.label).toBe(
      "#1F1EAF",
    )
    expect(
      TONE_ROLES_BY_COLOR_MODE.spectra6.secondaryText,
    ).toBe("#000000")
  })
})

describe("buildGrayToneRoles", () => {
  test("a 256-level panel lands every role on its exact target", () => {
    const roles = buildGrayToneRoles({
      levels: Array.from(
        { length: 256 },
        (_, level) => level,
      ),
    })

    expect([
      roles.secondaryText,
      roles.rule,
      roles.band,
    ]).toEqual(["#555555", "#999999", "#CCCCCC"])
  })

  test("an eight-level panel snaps every role to one of its own levels", () => {
    const roles = buildGrayToneRoles({
      levels: [0, 36, 73, 109, 146, 182, 219, 255],
    })

    expect([
      roles.secondaryText,
      roles.rule,
      roles.band,
    ]).toEqual(["#494949", "#929292", "#DBDBDB"])
  })
})
