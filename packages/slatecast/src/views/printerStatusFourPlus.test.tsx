import type { PrinterJob } from "@castkit/shared/viewData/types"
import userEvent from "@testing-library/user-event"
import {
  afterEach,
  describe,
  expect,
  onTestFinished,
  test,
} from "vitest"
import { page } from "vitest/browser"
import {
  buildDeviceProfile,
  buildPrinterJob,
  buildSettings,
  buildSnapshot,
} from "../__fixtures__/buildSnapshot.ts"
import { mountSlatecast } from "../__tests__/setup/mountSlatecast.tsx"
import { installTouchPointerFallback } from "../touchPointerFallback.ts"
import { __setPrinterPendingForStories } from "./PrinterStatus.tsx"
// This file measures boxes, so it needs the real rules.
import "../styles.css"

/**
 * Printer Status with four printers and up: the tiles, the 2×2 grid, the compact rows,
 * the "+N more" strip, details dialogs, keyboard/focus handling, and touch
 * edge clearance across real panels and the four test windows.
 */

const PANELS = [
  [
    "the 1280x720 workbench panel",
    {
      width: 1280,
      height: 720,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 720x720 square",
    {
      width: 720,
      height: 720,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 480x480 round porthole",
    {
      width: 480,
      height: 480,
      shape: "round",
      orientation: 0,
    },
  ],
  [
    "the 480x320 short panel",
    {
      width: 480,
      height: 320,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 720x1280 portrait panel",
    {
      width: 720,
      height: 1280,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 384x824 narrow window",
    {
      width: 384,
      height: 824,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 1080x1920 tall window",
    {
      width: 1080,
      height: 1920,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "the 3440x1440 ultrawide window",
    {
      width: 3440,
      height: 1440,
      shape: "square",
      orientation: 0,
    },
  ],
  [
    "a 720x1280 window turned 90°",
    {
      width: 720,
      height: 1280,
      shape: "square",
      orientation: 90,
    },
  ],
] as const

const PENDING = {
  "printer-2": "resume",
  "printer-7": "stop",
} as const

afterEach(() => {
  __setPrinterPendingForStories({})
})

const COUNTS = [4, 5, 6, 7, 8, 9, 10, 12] as const

const buildPrinters = (count: number): PrinterJob[] =>
  Array.from({ length: count }, (_, index) => {
    const printerNumber = index + 1
    const shared = {
      id: `printer-${printerNumber}`,
      name: `Printer ${printerNumber}`,
      jobName: `Sample_Part_${printerNumber}_-_PLA_Basic_-_Printer_${printerNumber}`,
      thumbnailPath: "/plate.png",
      currentLayer: 888,
      totalLayers: 999,
    }
    if (index === 0) {
      return buildPrinterJob({
        ...shared,
        currentLayer: 2236,
        totalLayers: 3360,
        percent: 99,
        finishAtMs: Date.now() + (50 * 60 + 50) * 60_000,
        filaments: [
          {
            name: "PLA Matte",
            color: "#1c1c1c",
            location: "AMS 3, slot 3",
          },
          {
            name: "Support for PLA",
            color: "#f1e7d0",
            location: "AMS 1, slot 1",
          },
        ],
      })
    }
    const shapes: Partial<PrinterJob>[] = [
      {},
      { state: "paused" },
      {
        state: "finished",
        percent: 100,
        finishAtMs: Date.now() - 600_000,
      },
      {
        state: "preparing",
        percent: 0,
        filamentText: undefined,
        filamentColor: undefined,
      },
      {
        state: "paused",
        problemText:
          "HMS_0700_2000_0002_0001 — AMS 1 slot 3 ran out",
      },
      {
        state: "failed",
        currentLayer: 2236,
        finishAtMs: Date.now() - 300_000,
      },
    ]
    return buildPrinterJob({
      ...shared,
      ...shapes[index % shapes.length],
    })
  })

const mountOnPanel = async ({
  width,
  height,
  printers,
  repaint = "instant",
  shape = "square",
  orientation = 0,
  hasViewDrawer = false,
  isViewHeld = false,
  leftSwipeViewId,
}: {
  width: number
  height: number
  printers: PrinterJob[]
  repaint?: "instant" | "slow"
  shape?: "square" | "round"
  orientation?: 0 | 90 | 180 | 270
  hasViewDrawer?: boolean
  isViewHeld?: boolean
  leftSwipeViewId?: string
}) => {
  __setPrinterPendingForStories(PENDING)
  await page.viewport(width, height)
  const mounted = await mountSlatecast({
    snapshot: buildSnapshot({
      view: "printer-status",
      device: buildDeviceProfile({
        width,
        height,
        hasTouch: true,
        hasViewDrawer,
        repaint,
        shape,
        ...(leftSwipeViewId ? { leftSwipeViewId } : {}),
        views: [
          {
            name: "Printer Status",
            clientId: "printer-status",
          },
          ...(hasViewDrawer
            ? [{ name: "Clock", clientId: "clock" }]
            : []),
        ],
      }),
      settings: buildSettings({
        orientation,
        isViewHeld,
      }),
      data: { printers: { printers } },
    }),
  })
  await document.fonts.ready
  return mounted
}

type Box = Pick<
  DOMRect,
  "left" | "right" | "top" | "bottom"
>

const isInside = ({
  inner,
  outer,
}: {
  inner: Box
  outer: Box
}) =>
  inner.left >= outer.left - 0.5 &&
  inner.right <= outer.right + 0.5 &&
  inner.top >= outer.top - 0.5 &&
  inner.bottom <= outer.bottom + 0.5

const isOverlapping = ({
  first,
  second,
}: {
  first: Box
  second: Box
}) =>
  first.left < second.right - 0.5 &&
  second.left < first.right - 0.5 &&
  first.top < second.bottom - 0.5 &&
  second.top < first.bottom - 0.5

const isDrawn = (element: Element) => {
  const box = element.getBoundingClientRect()
  return (
    box.width > 0 &&
    box.height > 0 &&
    getComputedStyle(element).display !== "none"
  )
}

const drawnWithin = ({
  root,
  selector,
}: {
  root: Element
  selector: string
}) =>
  Array.from(root.querySelectorAll(selector)).filter(
    isDrawn,
  )

const SECTION_SELECTOR = [
  ".printer-plate",
  ".printer-head",
  ".printer-job",
  ".printer-problem",
  ".printer-metrics",
  ".printer-band-ended",
  ".printer-band",
  ".printer-actions",
  ".printer-clear",
].join(", ")

const PART_SELECTOR = [
  SECTION_SELECTOR,
  ".printer-metric",
  ".printer-action",
  ".printer-state",
  ".printer-percent",
  ".printer-filament-count",
].join(", ")

const findCoveredControls = (
  selector = ".printer-status button, .printer-status a",
) =>
  drawnWithin({ root: document.body, selector }).flatMap(
    (control) => {
      const box = control.getBoundingClientRect()
      if (box.width <= 4 || box.height <= 4) {
        return []
      }
      const centerX = (box.left + box.right) / 2
      const centerY = (box.top + box.bottom) / 2
      const hit = document.elementFromPoint(
        centerX,
        centerY,
      )
      return hit && !control.contains(hit)
        ? [
            `center of ${control.className} lands on ${hit.getAttribute("data-castkit-target") ?? hit.className}`,
          ]
        : []
    },
  )

const findLayoutProblems = () => {
  const glass = {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  }
  const blocks = Array.from(
    document.querySelectorAll(
      ".printer-card, .printer-overflow",
    ),
  )
  const offGlass = blocks
    .filter(
      (block) =>
        !isInside({
          inner: block.getBoundingClientRect(),
          outer: glass,
        }),
    )
    .map((block) => `${block.className} leaves the glass`)
  const blockOverlaps = blocks.flatMap((block, index) =>
    blocks
      .slice(index + 1)
      .filter((other) =>
        isOverlapping({
          first: block.getBoundingClientRect(),
          second: other.getBoundingClientRect(),
        }),
      )
      .map(() => `card ${index + 1} overlaps another`),
  )
  const cardProblems = Array.from(
    document.querySelectorAll(".printer-card"),
  ).flatMap((card, cardIndex) => {
    const label = `card ${cardIndex + 1}`
    const cardBox = card.getBoundingClientRect()
    const outside = drawnWithin({
      root: card,
      selector: PART_SELECTOR,
    })
      .filter(
        (part) =>
          !isInside({
            inner: part.getBoundingClientRect(),
            outer: cardBox,
          }),
      )
      .map(
        (part) => `${label}: ${part.className} is outside`,
      )
    const sections = drawnWithin({
      root: card,
      selector: SECTION_SELECTOR,
    })
    const touching = sections.flatMap(
      (section, sectionIndex) =>
        sections
          .slice(sectionIndex + 1)
          .filter(
            (other) =>
              !section.contains(other) &&
              !other.contains(section) &&
              isOverlapping({
                first: section.getBoundingClientRect(),
                second: other.getBoundingClientRect(),
              }),
          )
          .map(
            (other) =>
              `${label}: ${section.className} overlaps ${other.className}`,
          ),
    )
    const filamentBox = card.querySelector(
      ".printer-metric.is-filament",
    )
    const filamentCount = card.querySelector(
      ".printer-filament-count",
    )
    const filamentProblems =
      filamentBox &&
      filamentCount &&
      isDrawn(filamentBox) &&
      isDrawn(filamentCount) &&
      !isInside({
        inner: filamentCount.getBoundingClientRect(),
        outer: filamentBox.getBoundingClientRect(),
      })
        ? [`${label}: the filament count leaves its box`]
        : []
    const stateLabel = card.querySelector<HTMLElement>(
      ".printer-state-label",
    )
    const stateProblems =
      stateLabel &&
      isDrawn(
        card.querySelector(".printer-state") ?? card,
      ) &&
      (stateLabel.offsetWidth < 24 ||
        stateLabel.scrollWidth > stateLabel.clientWidth + 1)
        ? [`${label}: the state has no room for its word`]
        : []
    return [
      ...outside,
      ...touching,
      ...filamentProblems,
      ...stateProblems,
    ]
  })
  const strip = document.querySelector(".printer-overflow")
  const stripBox = strip?.getBoundingClientRect()
  const stripProblems = stripBox
    ? Array.from(
        document.querySelectorAll(
          ".printer-overflow-count, .printer-overflow-item",
        ),
      )
        .filter(isDrawn)
        .map((chip) => chip.getBoundingClientRect())
        .filter(
          (chipBox) =>
            isOverlapping({
              first: chipBox,
              second: stripBox,
            }) &&
            !isInside({ inner: chipBox, outer: stripBox }),
        )
        .map(
          () => "a strip chip is cut by the strip's edge",
        )
    : []
  const roundStage = document.querySelector(
    ".stage.shape-round",
  )
  const roundProblems = roundStage
    ? (() => {
        const stageBox = roundStage.getBoundingClientRect()
        const centerX = (stageBox.left + stageBox.right) / 2
        const centerY = (stageBox.top + stageBox.bottom) / 2
        const radius =
          Math.min(stageBox.width, stageBox.height) / 2 +
          0.5
        return Array.from(
          document.querySelectorAll(
            ".printer-action, .printer-clear, .printer-name, .printer-band, .printer-overflow",
          ),
        )
          .filter(isDrawn)
          .filter((part) => {
            const box = part.getBoundingClientRect()
            return [
              [box.left, box.top],
              [box.right, box.top],
              [box.left, box.bottom],
              [box.right, box.bottom],
            ].some(
              ([cornerX = 0, cornerY = 0]) =>
                Math.hypot(
                  cornerX - centerX,
                  cornerY - centerY,
                ) > radius,
            )
          })
          .map(
            (part) =>
              `${part.className} reaches past the round glass`,
          )
      })()
    : []
  return [
    ...offGlass,
    ...blockOverlaps,
    ...cardProblems,
    ...stripProblems,
    ...roundProblems,
    ...findCoveredControls(),
  ]
}

const drawnPrinterNames = () =>
  Array.from(
    document.querySelectorAll(
      ".printer-card .printer-name",
    ),
  ).map((name) => name.textContent)

describe.each(
  PANELS,
)("Printer Status from four printers on %s", (_label, panel) => {
  test.each(
    COUNTS,
  )("%i printers fit without overlap and name every printer", async (count) => {
    await mountOnPanel({
      ...panel,
      printers: buildPrinters(count),
    })

    expect(findLayoutProblems()).toEqual([])

    const drawnCount = drawnPrinterNames().length
    const strip = document.querySelector(
      ".printer-overflow",
    )
    const hiddenNames = Array.from(
      document.querySelectorAll(".printer-overflow-name"),
    ).map((name) => name.textContent)

    expect(drawnCount + hiddenNames.length).toBe(count)
    expect(hiddenNames).toEqual(
      buildPrinters(count)
        .slice(drawnCount)
        .map((printer) => printer.name),
    )
    if (hiddenNames.length === 0) {
      expect(strip).toBeNull()
    } else {
      expect(
        strip?.querySelector(".printer-overflow-count")
          ?.textContent,
      ).toBe(
        hiddenNames.length === 1
          ? "+1 more printer ›"
          : `+${hiddenNames.length} more printers ›`,
      )
    }
  })
})

describe("Printer Status on the 1280x720 workbench panel", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test.each([
    { count: 4, columnCount: 2, plateFloor: 219 },
    { count: 6, columnCount: 3, plateFloor: 219 },
    { count: 9, columnCount: 3, plateFloor: 100 },
  ])("$count printers are tiles with every word under a picture at least $plateFloor px tall", async ({
    count,
    columnCount,
    plateFloor,
  }) => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(count),
    })

    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-layout"),
    ).toBe("tiles")
    const cards = Array.from(
      document.querySelectorAll(".printer-card"),
    )
    expect(cards).toHaveLength(count)
    expect(
      new Set(
        cards.map(
          (card) => card.getBoundingClientRect().left,
        ),
      ).size,
    ).toBe(columnCount)
    cards.forEach((card) => {
      const plate = card
        .querySelector(".printer-plate")
        ?.getBoundingClientRect()
      const body = card
        .querySelector(".printer-body")
        ?.getBoundingClientRect()
      expect(plate?.height).toBeGreaterThanOrEqual(
        card.querySelector(".printer-problem")
          ? plateFloor - 24
          : plateFloor,
      )
      expect(plate?.bottom).toBeLessThanOrEqual(
        body?.top ?? 0,
      )
    })
  })

  test("a tile keeps the layer, the finish time and the filament on the card", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })

    const metrics = Array.from(
      document
        .querySelector(".printer-card")
        ?.querySelectorAll<HTMLElement>(
          ".printer-metric",
        ) ?? [],
    )
    expect(metrics).toHaveLength(3)
    metrics.forEach((metric) => {
      expect(metric).toBeVisible()
    })
    expect(metrics[0]).toHaveTextContent("2236 / 3360")
    // Layer and Finishes are never cut; the filament name may be.
    metrics.slice(0, 2).forEach((metric) => {
      const value = metric.querySelector("dd span")
      expect(value?.scrollWidth).toBeLessThanOrEqual(
        (value?.clientWidth ?? 0) + 1,
      )
    })
  })

  test.each([
    { isViewHeld: false },
    { isViewHeld: true },
  ])("a narrow tile keeps a long printer name whole and room for the filament name, held $isViewHeld", async ({
    isViewHeld,
  }) => {
    await mountOnPanel({
      ...WORKBENCH,
      isViewHeld,
      printers: [
        buildPrinterJob({
          ...buildPrinters(1)[0],
          name: "Quadrahedron",
        }),
        ...buildPrinters(9).slice(1),
      ],
    })

    const card = document.querySelector(".printer-card")
    const name = card?.querySelector(".printer-name")
    expect(name?.scrollWidth).toBeLessThanOrEqual(
      name?.clientWidth ?? 0,
    )
    // A four-digit layer and a finish on another day take the most room.
    expect(
      card
        ?.querySelector(".printer-filament-name")
        ?.getBoundingClientRect().width,
    ).toBeGreaterThanOrEqual(44)
  })

  test.each([
    { width: 1280, height: 720, count: 9 },
    { width: 1920, height: 1080, count: 4 },
  ])("$count tiles at $width by $height keep controls a fingertip tall, and Pause and Stop at most 56 px", async ({
    count,
    height,
    width,
  }) => {
    await mountOnPanel({
      width,
      height,
      printers: buildPrinters(count),
    })

    const heightsOf = (selector: string) =>
      Array.from(document.querySelectorAll(selector)).map(
        (control) => control.getBoundingClientRect().height,
      )
    const actionHeights = heightsOf(".printer-action")
    expect(
      Math.min(...actionHeights),
    ).toBeGreaterThanOrEqual(48)
    expect(Math.max(...actionHeights)).toBeLessThanOrEqual(
      56,
    )
    // A fault stands in for the line of facts, so that card has no button.
    expect(
      Math.min(
        ...heightsOf(
          ".printer-card:not(:has(.printer-problem)) .printer-filament-button",
        ),
      ),
    ).toBeGreaterThanOrEqual(48)
  })

  test("a pending button in a tile shows its spinner and keeps its words for a screen reader", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })

    // `mountOnPanel` starts printer 2 resuming.
    const pending = document.querySelector(
      '.printer-action[data-is-pending="true"]',
    )
    expect(pending).toHaveAccessibleName("Resuming…")
    expect(
      pending?.querySelector(".printer-action-icon"),
    ).toBeVisible()
    expect(
      pending
        ?.querySelector(".printer-action-label")
        ?.getBoundingClientRect().width,
    ).toBeLessThanOrEqual(1)
  })

  test("a tile says how a print ended on the line of facts", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(7),
    })

    const failedCard = document.querySelector(
      '.printer-card[data-state="failed"]',
    )
    const ended = failedCard?.querySelector(
      ".printer-band-ended",
    )
    expect(ended).toBeVisible()
    expect(ended).toHaveTextContent("Stopped at layer 2236")
    expect(ended?.closest(".printer-band")).toBeNull()
  })

  test("ten printers draw nine rows, name the tenth, and keep buttons a fingertip tall", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(10),
    })

    const strip = document.querySelector(
      ".printer-overflow",
    )
    const heights = Array.from(
      document.querySelectorAll(".printer-action"),
    ).map((button) => button.getBoundingClientRect().height)

    expect(drawnPrinterNames()).toHaveLength(9)
    expect(strip).toBeVisible()
    expect(strip).toHaveTextContent(
      "+1 more printer ›10Printer 10Preparing",
    )
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(48)
  })

  test("fractional percentages round down to whole numbers", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          percent: 99.99,
        }),
        ...buildPrinters(5).slice(1),
      ],
    })

    expect(
      document.querySelector(".printer-percent")
        ?.textContent,
    ).toBe("99%")
  })
})

const LONG_JOB_NAME =
  "Very_Long_Multi_Plate_Assembly_With_Many_Parts_-_Plate_3_of_7_-_Matte_PETG_HF_-_0.4_mm_-_Printer_1"
const LONG_FAULT =
  "HMS_0700_2000_0002_0001 — The filament in AMS 1 slot 3 ran out. Load a new spool, then resume the print from the printer or from this panel."

describe("details dialogs and hidden printers", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test.each([
    4, 9,
  ])("%i printers: tapping a faulted job opens the full job name, file name, and fault", async (count) => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: LONG_JOB_NAME,
          state: "paused",
          problemText: LONG_FAULT,
          nozzleText: "0.4 mm hardened steel",
        }),
        ...buildPrinters(count).slice(1),
      ],
    })

    expect(findLayoutProblems()).toEqual([])

    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(jobButton)

    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).toHaveTextContent(LONG_FAULT)
    expect(dialog).toHaveTextContent(
      "Very Long Multi Plate Assembly With Many Parts",
    )
    expect(dialog).toHaveTextContent(LONG_JOB_NAME)
    expect(dialog).toHaveTextContent(
      "0.4 mm hardened steel",
    )
    expect(
      document
        .querySelector(".printer-card")
        ?.getAttribute("data-expanded"),
    ).toBe("false")
  })

  test("tapping the +N more strip lists every hidden printer", async () => {
    const printers = buildPrinters(20)
    await mountOnPanel({ ...WORKBENCH, printers })

    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Twenty printers drew no strip.")
    }
    const drawnCount = drawnPrinterNames().length
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    const listedNames = Array.from(
      document.querySelectorAll(
        '[role="dialog"] .filament-details-name',
      ),
    ).map((name) => name.textContent?.split(" · ")[0])

    expect(listedNames).toEqual(
      printers
        .slice(drawnCount)
        .map((printer) => printer.name),
    )
    expect(
      document.querySelector('[role="dialog"]'),
    ).toHaveTextContent("Failed")
  })

  test("the hidden-printer list follows live updates and closes when empty", async () => {
    const { server } = await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(12),
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Twelve printers drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    server.push({
      type: "printers",
      data: { printers: buildPrinters(10) },
    })

    await expect
      .poll(() =>
        Array.from(
          document.querySelectorAll(
            '[role="dialog"] .filament-details-name',
          ),
        ).map((name) => name.textContent?.split(" · ")[0]),
      )
      .toEqual(["Printer 10"])

    server.push({
      type: "printers",
      data: { printers: buildPrinters(9) },
    })

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })

  test("an empty feed clears open dialogs and a removed printer withdraws its confirmation", async () => {
    const { server } = await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(5),
    })
    const stopButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-action.is-stop",
      )
    if (!stopButton) {
      throw new Error("The first card has no Stop button.")
    }
    await userEvent.click(stopButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    server.push({
      type: "printers",
      data: { printers: buildPrinters(5).slice(1) },
    })
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()

    server.push({
      type: "printers",
      data: { printers: buildPrinters(12) },
    })
    await expect
      .poll(() =>
        document.querySelector(".printer-overflow"),
      )
      .not.toBeNull()
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Twelve printers drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    server.push({
      type: "printers",
      data: { printers: [] },
    })
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    server.push({
      type: "printers",
      data: { printers: buildPrinters(12) },
    })
    await expect
      .poll(() => drawnPrinterNames().length)
      .toBe(9)
    expect(
      document.querySelector('[role="dialog"]'),
    ).toBeNull()
  })

  test("a job name expanded with three printers collapses when four or more arrive", async () => {
    const { server } = await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(3),
    })
    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(jobButton)
    expect(
      document
        .querySelector(".printer-card")
        ?.getAttribute("data-expanded"),
    ).toBe("true")

    server.push({
      type: "printers",
      data: { printers: buildPrinters(9) },
    })

    await expect
      .poll(() => drawnPrinterNames().length)
      .toBe(9)
    expect(
      document.querySelectorAll(
        '.printer-card[data-expanded="true"]',
      ),
    ).toHaveLength(0)
  })
})

describe("dialog keyboard focus and motion", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test("Enter opens details on Close, Tab stays inside, and Escape returns focus", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })
    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    jobButton.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    const closeButton = document.querySelector(
      '[role="dialog"] .filament-details-close',
    )
    expect(document.activeElement).toBe(closeButton)

    await userEvent.tab()
    expect(document.activeElement).toBe(closeButton)
    await userEvent.tab({ shift: true })
    expect(document.activeElement).toBe(closeButton)

    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    expect(document.activeElement).toBe(jobButton)
  })

  test("Stop confirmation starts on Keep printing and holds Tab", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })
    const stopButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-action.is-stop",
      )
    if (!stopButton) {
      throw new Error("The first card has no Stop button.")
    }
    await userEvent.click(stopButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    expect(document.activeElement).toHaveTextContent(
      "Keep printing",
    )
    await userEvent.tab()
    await userEvent.tab()
    expect(document.activeElement).toHaveTextContent(
      "Keep printing",
    )

    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })

  test("an instant panel animates details open and closed", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
      repaint: "instant",
    })
    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(jobButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    expect(
      getComputedStyle(
        document.querySelector(
          '[role="dialog"]',
        ) as Element,
      ).animationName,
    ).toBe("printer-details-enter")

    const closeButton =
      document.querySelector<HTMLButtonElement>(
        '[role="dialog"] .filament-details-close',
      )
    if (!closeButton) {
      throw new Error("The dialog has no Close button.")
    }
    await userEvent.click(closeButton)
    expect(
      document
        .querySelector(".printer-details-dialog")
        ?.getAttribute("data-closing"),
    ).toBe("true")
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })

  test("a slow panel shows and removes details without motion", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
      repaint: "slow",
    })
    const slowJobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!slowJobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(slowJobButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    expect(
      getComputedStyle(
        document.querySelector(
          '[role="dialog"]',
        ) as Element,
      ).animationName,
    ).toBe("none")
  })
})

describe("navigation edges, held views, and drag scroll", () => {
  test("touch padding keeps controls clear of the Views drawer and hand-back edges", async () => {
    await mountOnPanel({
      width: 384,
      height: 824,
      printers: buildPrinters(11),
      hasViewDrawer: true,
      isViewHeld: true,
      leftSwipeViewId: "clock",
    })

    expect(findCoveredControls()).toEqual([])
  })

  test("opening the Views drawer over a Stop confirmation makes the view behind it inert", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      printers: buildPrinters(9),
      hasViewDrawer: true,
    })
    const stopButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-action.is-stop",
      )
    if (!stopButton) {
      throw new Error("The first card has no Stop button.")
    }
    await userEvent.click(stopButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    const drawerHandle =
      document.querySelector<HTMLButtonElement>(
        ".view-edge-handle.is-right",
      )
    if (!drawerHandle) {
      throw new Error("The panel has no right drawer edge.")
    }
    await userEvent.click(drawerHandle)
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()

    await userEvent.tab()
    await userEvent.keyboard("{Enter}")
    expect(
      server.commands.filter(
        (command) => command.action === "printer_stop",
      ),
    ).toEqual([])

    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() =>
        document.querySelector('[aria-label="Views"]'),
      )
      .toBeNull()
  })

  test("a finger drag scrolls the hidden-printer list through the WebKit touch fallback", async () => {
    const uninstall = installTouchPointerFallback()
    onTestFinished(uninstall)

    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: buildPrinters(12),
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Twelve printers drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    if (!box) {
      throw new Error("The dialog did not mount.")
    }
    const bounds = box.getBoundingClientRect()
    const startX = (bounds.left + bounds.right) / 2
    const startY = bounds.bottom - 20
    const endY = bounds.top + 20
    const dispatchTouch = ({
      type,
      clientY,
    }: {
      type: "touchstart" | "touchmove" | "touchend"
      clientY: number
    }) => {
      if (type === "touchstart") {
        box.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerId: 11,
            pointerType: "touch",
            clientX: startX,
            clientY,
          }),
        )
      }
      box.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          changedTouches: [
            new Touch({
              identifier: 11,
              target: box,
              clientX: startX,
              clientY,
            }),
          ],
        }),
      )
    }

    dispatchTouch({ type: "touchstart", clientY: startY })
    dispatchTouch({
      type: "touchmove",
      clientY: (startY + endY) / 2,
    })
    dispatchTouch({ type: "touchmove", clientY: endY })
    dispatchTouch({ type: "touchend", clientY: endY })

    expect(box.scrollTop).toBeGreaterThan(20)
  })
})

describe("a single printer on a small round panel", () => {
  const assertControlsInsideRoundAndClear = ({
    size,
    isViewHeld,
    expectedControlCount,
  }: {
    size: number
    isViewHeld: boolean
    expectedControlCount: number
  }) => {
    const controls = drawnWithin({
      root: document.body,
      selector:
        ".printer-filament-button, .printer-action, .printer-clear",
    })
    expect(controls).toHaveLength(expectedControlCount)
    const radius = size / 2
    controls.forEach((control) => {
      const box = control.getBoundingClientRect()
      const farthestX = Math.max(
        Math.abs(box.left - radius),
        Math.abs(box.right - radius),
      )
      const farthestY = Math.max(
        Math.abs(box.top - radius),
        Math.abs(box.bottom - radius),
      )
      // The farthest corner bounds the other three, with half a pixel of subpixel slack.
      expect(
        Math.hypot(farthestX, farthestY),
      ).toBeLessThanOrEqual(radius + 0.5)
    })
    if (isViewHeld) {
      const handBackEdges = Array.from(
        document.querySelectorAll(".hand-back-edge"),
      )
      expect(handBackEdges).toHaveLength(2)
      controls.forEach((control) => {
        const controlBox = control.getBoundingClientRect()
        handBackEdges.forEach((edge) => {
          expect(
            isOverlapping({
              first: controlBox,
              second: edge.getBoundingClientRect(),
            }),
          ).toBe(false)
        })
      })
    }
    expect(findCoveredControls()).toEqual([])
  }

  test.each(
    [240, 289, 320].flatMap((size) =>
      [false, true].flatMap((isViewHeld) =>
        ([0, 90] as const).map((orientation) => ({
          size,
          isViewHeld,
          orientation,
        })),
      ),
    ),
  )("keeps Filaments and controls inside the circle at $size px, held $isViewHeld, turned $orientation°", async ({
    size,
    isViewHeld,
    orientation,
  }) => {
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      orientation,
      isViewHeld,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: "Cup",
          thumbnailPath: undefined,
          percent: 12,
          state: "printing",
          currentLayer: 4,
          totalLayers: 40,
          remainingMinutes: 8,
          filamentText: "PLA",
          filamentColor: "#1c1c1c",
          filaments: [
            {
              name: "PLA",
              color: "#1c1c1c",
              location: "slot 1",
            },
          ],
        }),
      ],
    })

    const button = page.getByRole("button", {
      name: "PLA. Show 1 filament for this print",
    })
    await expect.element(button).toBeVisible()
    assertControlsInsideRoundAndClear({
      size,
      isViewHeld,
      expectedControlCount: 3,
    })
    await button.click()
    await expect
      .element(
        page.getByRole("dialog", {
          name: "Filaments in this print",
        }),
      )
      .toBeVisible()
  })

  test.each(
    [240, 289, 320].flatMap((size) =>
      [
        {
          state: "paused" as const,
          thumbnailPath: undefined,
          expectedControlCount: 3,
        },
        {
          state: "paused" as const,
          thumbnailPath: "/plate.png",
          expectedControlCount: 3,
        },
        {
          state: "failed" as const,
          thumbnailPath: undefined,
          expectedControlCount: 1,
        },
      ].map((variant) => ({
        size,
        ...variant,
      })),
    ),
  )("keeps controls inside the circle with a fault ($state, thumb $thumbnailPath) at $size px", async ({
    size,
    state,
    thumbnailPath,
    expectedControlCount,
  }) => {
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      isViewHeld: true,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: "Cup",
          thumbnailPath,
          percent: 45,
          state,
          problemText:
            "HMS_0700_2000_0002_0001 — AMS 1 slot 3 ran out",
          currentLayer: 4,
          totalLayers: 40,
          remainingMinutes: 8,
          filamentText: "PLA",
          filamentColor: "#1c1c1c",
          filaments: [
            {
              name: "PLA",
              color: "#1c1c1c",
              location: "slot 1",
            },
          ],
        }),
      ],
    })

    await expect
      .element(page.getByRole("status"))
      .toBeVisible()
    assertControlsInsideRoundAndClear({
      size,
      isViewHeld: true,
      expectedControlCount,
    })
  })

  test.each([
    240, 289,
  ])("tapping the job name at %i px opens full details without pushing controls off the glass", async (size) => {
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      isViewHeld: true,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: LONG_JOB_NAME,
          thumbnailPath: undefined,
          percent: 45,
          state: "paused",
          problemText: LONG_FAULT,
          nozzleText: "0.4 mm hardened steel",
          currentLayer: 4,
          totalLayers: 40,
          remainingMinutes: 8,
          filamentText: "PLA",
          filamentColor: "#1c1c1c",
          filaments: [
            {
              name: "PLA",
              color: "#1c1c1c",
              location: "slot 1",
            },
          ],
        }),
      ],
    })

    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The card has no job button.")
    }
    expect(jobButton.getAttribute("aria-haspopup")).toBe(
      "dialog",
    )
    await userEvent.click(jobButton)

    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).toHaveTextContent(LONG_FAULT)
    expect(dialog).toHaveTextContent(LONG_JOB_NAME)
    expect(dialog).toHaveTextContent(
      "0.4 mm hardened steel",
    )
    expect(dialog).toHaveTextContent("Layer 4 / 40")
    expect(
      document
        .querySelector(".printer-card")
        ?.getAttribute("data-expanded"),
    ).toBe("false")

    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    assertControlsInsideRoundAndClear({
      size,
      isViewHeld: true,
      expectedControlCount: 3,
    })
  })
})
