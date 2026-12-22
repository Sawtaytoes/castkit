import { describe, expect, test } from "vitest"
import {
  GRAYSCALE4_PALETTE,
  GRAYSCALE16_PALETTE,
  MONOCHROME_PALETTE,
  type Palette,
  type RgbColor,
  SPECTRA6_DEFAULT_PALETTE,
} from "../panels/palette.ts"
import {
  buildGoldenPixels,
  GOLDEN_LARGE_SIZE,
  GOLDEN_SMALL_SIZE,
} from "./__fixtures__/quantizeGoldenInput.ts"
import {
  GOLDEN_LARGE_CHECKSUMS,
  GOLDEN_SMALL_OUTPUTS,
} from "./__fixtures__/quantizeGoldenOutputs.ts"
import {
  type QuantizeAlgorithm,
  quantizeRgbaToPalette,
  quantizeRgbaWithDitherRegions,
} from "./quantize.ts"

/** A flat field of one RGB color, as the RGBA pixels the quantizer takes. */
const buildSolidPixels = ({
  width,
  height,
  color,
}: {
  width: number
  height: number
  color: [number, number, number]
}) => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  Array.from({ length: width * height }).forEach(
    (_unused, pixelIndex) => {
      const byteOffset = pixelIndex * 4
      pixels[byteOffset] = color[0]
      pixels[byteOffset + 1] = color[1]
      pixels[byteOffset + 2] = color[2]
      pixels[byteOffset + 3] = 255
    },
  )
  return pixels
}

/** The RGB triple at one pixel coordinate. */
const readPixel = ({
  pixels,
  width,
  columnIndex,
  rowIndex,
}: {
  pixels: Uint8ClampedArray
  width: number
  columnIndex: number
  rowIndex: number
}) => {
  const byteOffset = (rowIndex * width + columnIndex) * 4
  return [
    pixels[byteOffset],
    pixels[byteOffset + 1],
    pixels[byteOffset + 2],
  ]
}

/** Every distinct RGB triple present in a quantized result. */
const collectColors = (pixels: Uint8ClampedArray) =>
  Array.from({ length: pixels.length / 4 })
    .map((_unused, pixelIndex) =>
      [
        pixels[pixelIndex * 4],
        pixels[pixelIndex * 4 + 1],
        pixels[pixelIndex * 4 + 2],
      ].join(","),
    )
    .filter(
      (color, index, colors) =>
        colors.indexOf(color) === index,
    )

const getIsPaletteMember = ({
  color,
  palette,
}: {
  color: string
  palette: Palette
}) =>
  palette.some(
    (paletteColor) => paletteColor.join(",") === color,
  )

describe("quantizeRgbaToPalette", () => {
  test("threshold snaps a light gray to white and a dark gray to black", () => {
    const width = 4
    const height = 4

    const lightResult = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [200, 200, 200],
      }),
      width,
      height,
      palette: MONOCHROME_PALETTE,
      algorithm: "threshold",
    })
    const darkResult = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [40, 40, 40],
      }),
      width,
      height,
      palette: MONOCHROME_PALETTE,
      algorithm: "threshold",
    })

    expect(collectColors(lightResult)).toEqual([
      "255,255,255",
    ])
    expect(collectColors(darkResult)).toEqual(["0,0,0"])
  })

  test("ordered varies neighboring pixels on a flat field where threshold does not", () => {
    const width = 8
    const height = 8
    const midGray = buildSolidPixels({
      width,
      height,
      color: [128, 128, 128],
    })

    const thresholdResult = quantizeRgbaToPalette({
      rgbaPixels: midGray,
      width,
      height,
      palette: MONOCHROME_PALETTE,
      algorithm: "threshold",
    })
    const orderedResult = quantizeRgbaToPalette({
      rgbaPixels: midGray,
      width,
      height,
      palette: MONOCHROME_PALETTE,
      algorithm: "ordered",
    })

    const readAt = (
      pixels: Uint8ClampedArray,
      columnIndex: number,
    ) =>
      readPixel({
        pixels,
        width,
        columnIndex,
        rowIndex: 0,
      })

    // Threshold has no spatial term: every pixel of a flat field is identical.
    expect(readAt(thresholdResult, 0)).toEqual(
      readAt(thresholdResult, 1),
    )
    // The Bayer bias is what makes `ordered` ordered — adjacent cells of the
    // 8×8 matrix differ, so the same input color lands on different inks.
    expect(readAt(orderedResult, 0)).not.toEqual(
      readAt(orderedResult, 1),
    )
    expect(collectColors(orderedResult).sort()).toEqual([
      "0,0,0",
      "255,255,255",
    ])
  })

  test("every error-diffusion algorithm emits only palette colors", () => {
    const width = 8
    const height = 8
    const pixels = buildSolidPixels({
      width,
      height,
      color: [120, 90, 160],
    })

    const algorithms = [
      "floyd-steinberg",
      "atkinson",
      "stucki",
      "sierra",
    ] as const

    algorithms.forEach((algorithm) => {
      const result = quantizeRgbaToPalette({
        rgbaPixels: pixels,
        width,
        height,
        palette: SPECTRA6_DEFAULT_PALETTE,
        algorithm,
      })

      collectColors(result).forEach((color) => {
        expect(
          getIsPaletteMember({
            color,
            palette: SPECTRA6_DEFAULT_PALETTE,
          }),
        ).toBe(true)
      })
    })
  })

  test("neutral protection keeps gray off the color inks, but not saturated red", () => {
    const width = 8
    const height = 8

    // Chroma 0 — an anti-aliased text edge. Must resolve to the palette's
    // darkest/lightest ends only, or letter edges speckle red/green on glass.
    const neutralResult = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [128, 128, 128],
      }),
      width,
      height,
      palette: SPECTRA6_DEFAULT_PALETTE,
      algorithm: "floyd-steinberg",
    })

    expect(collectColors(neutralResult).sort()).toEqual([
      "0,0,0",
      "208,210,210",
    ])

    // Chroma 170 — a genuine panel color, which must still reach the red ink.
    const saturatedResult = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [200, 30, 30],
      }),
      width,
      height,
      palette: SPECTRA6_DEFAULT_PALETTE,
      algorithm: "floyd-steinberg",
    })

    expect(collectColors(saturatedResult)).toContain(
      "206,36,38",
    )
  })

  test("a mono palette skips neutral protection and still only emits its two inks", () => {
    const width = 8
    const height = 8

    const result = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [128, 128, 128],
      }),
      width,
      height,
      palette: MONOCHROME_PALETTE,
      algorithm: "atkinson",
    })

    collectColors(result).forEach((color) => {
      expect(
        getIsPaletteMember({
          color,
          palette: MONOCHROME_PALETTE,
        }),
      ).toBe(true)
    })
  })
})

describe("GRAYSCALE16_PALETTE", () => {
  test("has sixteen neutral levels 17 apart, black first and white last", () => {
    expect(GRAYSCALE16_PALETTE).toHaveLength(16)
    GRAYSCALE16_PALETTE.forEach((color, levelIndex) => {
      expect(color).toEqual([
        levelIndex * 17,
        levelIndex * 17,
        levelIndex * 17,
      ])
    })
    expect(GRAYSCALE16_PALETTE[0]).toEqual([0, 0, 0])
    expect(GRAYSCALE16_PALETTE[15]).toEqual([255, 255, 255])
  })

  test("every level survives the firmware's top-nibble read as its own step", () => {
    // The it8951e patch keeps `value >> 4`; a level that rounded onto a
    // neighbour would collapse two server-side grays into one panel step.
    GRAYSCALE16_PALETTE.forEach((color, levelIndex) => {
      expect(color[0] >> 4).toBe(levelIndex)
    })
  })

  test("threshold lands a mid gray on one flat level instead of a two-tone dither", () => {
    const width = 8
    const height = 8

    const result = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [128, 128, 128],
      }),
      width,
      height,
      palette: GRAYSCALE16_PALETTE,
      algorithm: "threshold",
    })

    // 128 sits between levels 7 (119) and 8 (136); the nearest is 136.
    expect(collectColors(result)).toEqual(["136,136,136"])
  })

  test("floyd-steinberg on a mid gray stays within one step of the source", () => {
    const width = 8
    const height = 8

    const result = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [128, 128, 128],
      }),
      width,
      height,
      palette: GRAYSCALE16_PALETTE,
      algorithm: "floyd-steinberg",
    })

    // Error diffusion may alternate the two neighbouring levels; it must
    // never reach for black or white the way the mono palette forces it to.
    collectColors(result).forEach((color) => {
      expect(["119,119,119", "136,136,136"]).toContain(
        color,
      )
    })
  })
})

/**
 * Rec.601 luma as ESPHome's `display_color_utils.h` computes it: the
 * 0.299/0.587/0.114 weights scaled by 256, rounded. The weights sum to 256,
 * so a neutral gray's luma is its own value.
 */
const getRec601Luma = (color: RgbColor) =>
  (77 * color[0] + 150 * color[1] + 29 * color[2] + 128) >>
  8

/**
 * A port of `color_to_gray4` from the `epaper_spi` driver in esphome PR
 * #22983 (`components/epaper_spi/colorconv.h`), as written:
 * `min(3, (rec601_luma(color) + 32) >> 6)`. Level 0 is black, 3 is white.
 */
const getDriverGray4Level = (color: RgbColor) =>
  Math.min(3, (getRec601Luma(color) + 32) >> 6)

describe("GRAYSCALE4_PALETTE", () => {
  test("has four neutral levels, black first and white last", () => {
    expect(GRAYSCALE4_PALETTE).toEqual([
      [0, 0, 0],
      [85, 85, 85],
      [144, 144, 144],
      [255, 255, 255],
    ])
  })

  test("the gray4 driver maps the palette to levels 0, 1, 2, and 3 in order", () => {
    // A step that landed in a neighbor's bin would collapse two server-side
    // grays into one panel level.
    expect(
      GRAYSCALE4_PALETTE.map(getDriverGray4Level),
    ).toEqual([0, 1, 2, 3])
  })

  test("the light gray also holds under a uniform three-step rounding", () => {
    // If the upstream formula moves to `round(value × 3 / 255)`, every step
    // must still land on its own level.
    expect(
      GRAYSCALE4_PALETTE.map((color) =>
        Math.round((color[0] * 3) / 255),
      ),
    ).toEqual([0, 1, 2, 3])
  })

  test("an evenly spaced 170 would paint white on the gray4 driver", () => {
    // Why the light gray is 144 and not 170: the driver's level-2 bin ends
    // at 159.
    expect(getDriverGray4Level([170, 170, 170])).toBe(3)
  })

  test("threshold lands a dark mid gray on 85 and a light mid gray on 144, never on black or white", () => {
    const width = 8
    const height = 8

    const quantizeSolidGray = (value: number) =>
      collectColors(
        quantizeRgbaToPalette({
          rgbaPixels: buildSolidPixels({
            width,
            height,
            color: [value, value, value],
          }),
          width,
          height,
          palette: GRAYSCALE4_PALETTE,
          algorithm: "threshold",
        }),
      )

    // Neutral protection used to send every pixel of an all-neutral palette
    // to its darkest or lightest ink. These would read 0 and 255 if it came
    // back.
    expect(quantizeSolidGray(100)).toEqual(["85,85,85"])
    expect(quantizeSolidGray(160)).toEqual(["144,144,144"])
  })

  test("floyd-steinberg on a mid gray dithers between 85 and 144 only", () => {
    const width = 8
    const height = 8

    const result = quantizeRgbaToPalette({
      rgbaPixels: buildSolidPixels({
        width,
        height,
        color: [128, 128, 128],
      }),
      width,
      height,
      palette: GRAYSCALE4_PALETTE,
      algorithm: "floyd-steinberg",
    })

    // 128 sits between levels 1 (85) and 2 (144). Error diffusion alternates
    // the two; it must never reach for black or white.
    expect(collectColors(result).toSorted()).toEqual([
      "144,144,144",
      "85,85,85",
    ])
  })

  test("a black-to-white ramp reaches all four driver levels", () => {
    const width = 256
    const height = 1
    const rampPixels = new Uint8ClampedArray(
      Array.from({ length: width }).flatMap(
        (_unused, columnIndex) => [
          columnIndex,
          columnIndex,
          columnIndex,
          255,
        ],
      ),
    )

    const result = quantizeRgbaToPalette({
      rgbaPixels: rampPixels,
      width,
      height,
      palette: GRAYSCALE4_PALETTE,
      algorithm: "threshold",
    })

    const colors = collectColors(result)

    expect(colors).toEqual([
      "0,0,0",
      "85,85,85",
      "144,144,144",
      "255,255,255",
    ])
    expect(
      colors.map((color) => {
        const [red = 0, green = 0, blue = 0] = color
          .split(",")
          .map(Number)

        return getDriverGray4Level([
          red,
          green,
          blue,
        ] as const)
      }),
    ).toEqual([0, 1, 2, 3])
  })
})

/**
 * A quantized buffer as one hex digit per pixel — the index of its palette
 * entry — one string per row, the form `GOLDEN_SMALL_OUTPUTS` is written in.
 * A pixel that is not an opaque palette entry reads as `?`.
 */
const encodePaletteIndexRows = ({
  pixels,
  palette,
  width,
  height,
}: {
  pixels: Uint8ClampedArray
  palette: Palette
  width: number
  height: number
}) =>
  Array.from({ length: height }, (_unused, rowIndex) =>
    Array.from(
      { length: width },
      (_unusedCell, columnIndex) => {
        const byteOffset =
          (rowIndex * width + columnIndex) * 4
        const colorIndex = palette.findIndex(
          (color) =>
            color[0] === pixels[byteOffset] &&
            color[1] === pixels[byteOffset + 1] &&
            color[2] === pixels[byteOffset + 2],
        )

        return colorIndex < 0 ||
          pixels[byteOffset + 3] !== 255
          ? "?"
          : colorIndex.toString(16)
      },
    ).join(""),
  )

/** 32-bit FNV-1a over every byte, as eight hex digits. */
const getFnv1aChecksum = (bytes: Uint8ClampedArray) =>
  (
    bytes.reduce(
      (hash, byte) => Math.imul(hash ^ byte, 0x01000193),
      0x811c9dc5,
    ) >>> 0
  )
    .toString(16)
    .padStart(8, "0")

const GOLDEN_PALETTES = {
  monochrome: MONOCHROME_PALETTE,
  grayscale16: GRAYSCALE16_PALETTE,
  spectra6: SPECTRA6_DEFAULT_PALETTE,
} as const

const GOLDEN_ALGORITHMS: QuantizeAlgorithm[] = [
  "threshold",
  "ordered",
  "floyd-steinberg",
  "atkinson",
  "stucki",
  "sierra",
]

const GOLDEN_CASES = Object.entries(
  GOLDEN_PALETTES,
).flatMap(([paletteName, palette]) =>
  GOLDEN_ALGORITHMS.map((algorithm) => ({
    paletteName:
      paletteName as keyof typeof GOLDEN_PALETTES,
    palette,
    algorithm,
  })),
)

describe("quantizeRgbaToPalette matches the image-q output it replaced", () => {
  test.each(
    GOLDEN_CASES,
  )("$paletteName with $algorithm, pixel by pixel", ({
    paletteName,
    palette,
    algorithm,
  }) => {
    const result = quantizeRgbaToPalette({
      rgbaPixels: buildGoldenPixels(GOLDEN_SMALL_SIZE),
      ...GOLDEN_SMALL_SIZE,
      palette,
      algorithm,
    })

    expect(
      encodePaletteIndexRows({
        pixels: result,
        palette,
        ...GOLDEN_SMALL_SIZE,
      }),
    ).toEqual(GOLDEN_SMALL_OUTPUTS[paletteName][algorithm])
  })

  test.each(
    GOLDEN_CASES,
  )("$paletteName with $algorithm, by checksum", ({
    paletteName,
    palette,
    algorithm,
  }) => {
    const result = quantizeRgbaToPalette({
      rgbaPixels: buildGoldenPixels(GOLDEN_LARGE_SIZE),
      ...GOLDEN_LARGE_SIZE,
      palette,
      algorithm,
    })

    expect(getFnv1aChecksum(result)).toBe(
      GOLDEN_LARGE_CHECKSUMS[paletteName][algorithm],
    )
  })
})

describe("quantizeRgbaWithDitherRegions", () => {
  const FRAME_WIDTH = 12
  const FRAME_HEIGHT = 8
  const REGION = { left: 4, top: 2, width: 6, height: 4 }
  const MID_GRAY = 100

  const buildFlatFrame = ({
    width,
    height,
  }: {
    width: number
    height: number
  }) =>
    new Uint8ClampedArray(
      Array.from({ length: width * height }, () => [
        MID_GRAY,
        MID_GRAY,
        MID_GRAY,
        255,
      ]).flat(),
    )

  const readRedChannel = ({
    pixels,
    width,
    column,
    row,
  }: {
    pixels: Uint8ClampedArray
    width: number
    column: number
    row: number
  }) => pixels[(row * width + column) * 4]

  const getIsInsideRegion = ({
    column,
    row,
  }: {
    column: number
    row: number
  }) =>
    column >= REGION.left &&
    column < REGION.left + REGION.width &&
    row >= REGION.top &&
    row < REGION.top + REGION.height

  const output = quantizeRgbaWithDitherRegions({
    rgbaPixels: buildFlatFrame({
      width: FRAME_WIDTH,
      height: FRAME_HEIGHT,
    }),
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    palette: MONOCHROME_PALETTE,
    algorithm: "floyd-steinberg",
    ditherRegions: [REGION],
  })

  const cells = Array.from(
    { length: FRAME_WIDTH * FRAME_HEIGHT },
    (_, index) => ({
      column: index % FRAME_WIDTH,
      row: Math.floor(index / FRAME_WIDTH),
    }),
  )

  test("thresholds every pixel outside the region to the nearest ink", () => {
    const outsideValues = cells
      .filter((cell) => !getIsInsideRegion(cell))
      .map((cell) =>
        readRedChannel({
          pixels: output,
          width: FRAME_WIDTH,
          ...cell,
        }),
      )

    expect(new Set(outsideValues)).toEqual(new Set([0]))
  })

  test("dithers inside the region exactly as the region alone, so no error leaks in or out", () => {
    const regionAlone = quantizeRgbaToPalette({
      rgbaPixels: buildFlatFrame({
        width: REGION.width,
        height: REGION.height,
      }),
      width: REGION.width,
      height: REGION.height,
      palette: MONOCHROME_PALETTE,
      algorithm: "floyd-steinberg",
    })
    const insideValues = cells
      .filter((cell) => getIsInsideRegion(cell))
      .map((cell) =>
        readRedChannel({
          pixels: output,
          width: FRAME_WIDTH,
          ...cell,
        }),
      )
    const aloneValues = Array.from(
      { length: REGION.width * REGION.height },
      (_, index) => regionAlone[index * 4],
    )

    expect(insideValues).toEqual(aloneValues)
    expect(new Set(insideValues)).toEqual(new Set([0, 255]))
  })

  test("clips a region that runs past the frame edge", () => {
    const clipped = quantizeRgbaWithDitherRegions({
      rgbaPixels: buildFlatFrame({
        width: FRAME_WIDTH,
        height: FRAME_HEIGHT,
      }),
      width: FRAME_WIDTH,
      height: FRAME_HEIGHT,
      palette: MONOCHROME_PALETTE,
      algorithm: "floyd-steinberg",
      ditherRegions: [
        { left: 8, top: -3, width: 20, height: 6 },
      ],
    })

    expect(clipped.length).toBe(
      FRAME_WIDTH * FRAME_HEIGHT * 4,
    )
    // Only columns 8 and up of rows 0-2 are both in the region and on the
    // frame.
    const regionAlone = quantizeRgbaToPalette({
      rgbaPixels: buildFlatFrame({
        width: FRAME_WIDTH - 8,
        height: 3,
      }),
      width: FRAME_WIDTH - 8,
      height: 3,
      palette: MONOCHROME_PALETTE,
      algorithm: "floyd-steinberg",
    })
    const readCells = (isInside: boolean) =>
      cells
        .filter(
          ({ column, row }) =>
            (column >= 8 && row < 3) === isInside,
        )
        .map((cell) =>
          readRedChannel({
            pixels: clipped,
            width: FRAME_WIDTH,
            ...cell,
          }),
        )
    expect(readCells(true)).toEqual(
      Array.from(
        { length: (FRAME_WIDTH - 8) * 3 },
        (_, index) => regionAlone[index * 4],
      ),
    )
    expect(new Set(readCells(true))).toEqual(
      new Set([0, 255]),
    )
    expect(new Set(readCells(false))).toEqual(new Set([0]))
  })
})
