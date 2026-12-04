import type { PrinterJob } from "@castkit/shared/viewData/types"
import userEvent from "@testing-library/user-event"
import {
  afterEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest"
import { page } from "vitest/browser"
import {
  buildDeviceProfile,
  buildPrinterJob,
  buildSettings,
  buildSnapshot,
} from "../__fixtures__/buildSnapshot.ts"
import { mountSlatecast } from "../__tests__/setup/mountSlatecast.tsx"
import { nowMs } from "../state.ts"
import { installTouchPointerFallback } from "../touchPointerFallback.ts"
import {
  __setPrinterPendingForStories,
  isTextCut,
} from "./PrinterStatus.tsx"
// This file measures boxes, so it needs the real rules.
import "../styles.css"

/**
 * Printer Status with four printers and up: the 2×2 grid, the compact rows,
 * and the "+N more" strip. Every count is measured on every panel, because
 * the three defects the owner found in the first version were all boxes on
 * top of other boxes or past their edge:
 *
 * - from seven rows, the progress band sat on Pause and Stop;
 * - "2 filaments · Details ›" ran out of the first card's filament box;
 * - from ten printers, the tenth was dropped with nothing on the glass to
 *   say so.
 *
 * The four test windows are here too, because a phone opens this view as
 * readily as the wall panel does.
 */

const PANELS = [
  [
    "the 1280x720 workbench panel",
    { width: 1280, height: 720 },
  ],
  ["the 720x720 square", { width: 720, height: 720 }],
  ["the 480x480 porthole", { width: 480, height: 480 }],
  ["the 480x320 short panel", { width: 480, height: 320 }],
  [
    "the 720x1280 portrait panel",
    { width: 720, height: 1280 },
  ],
  ["the 2560x1440 browser", { width: 2560, height: 1440 }],
  [
    "the 384x824 narrow window",
    { width: 384, height: 824 },
  ],
  [
    "the 1080x1920 tall window",
    { width: 1080, height: 1920 },
  ],
  [
    "the 3440x1440 ultrawide window",
    { width: 3440, height: 1440 },
  ],
  /*
   * Both sides of every cutoff: the 760 px and 1100 px row widths, the
   * height a 2×2 grid needs, the width that puts its picture beside the
   * facts, and the sizes an earlier review found clipped. On a touch panel
   * four printers and up pad 32 px sides and 24 px top and bottom, clear of
   * the navigation edges, so each sits 12 px wider and taller than it
   * would with the view's usual 26 px and 18 px.
   */
  ["the 771x712 window", { width: 771, height: 712 }],
  ["the 773x712 window", { width: 773, height: 712 }],
  ["the 613x482 window", { width: 613, height: 482 }],
  ["the 662x632 window", { width: 662, height: 632 }],
  ["the 662x902 window", { width: 662, height: 902 }],
  ["the 1111x712 window", { width: 1111, height: 712 }],
  ["the 1113x712 window", { width: 1113, height: 712 }],
  ["the 1195x732 window", { width: 1195, height: 732 }],
  ["the 1196x732 window", { width: 1196, height: 732 }],
  ["the 1212x608 window", { width: 1212, height: 608 }],
  ["the 1212x671 window", { width: 1212, height: 671 }],
  ["the 1212x672 window", { width: 1212, height: 672 }],
  /*
   * A stacked grid's pictures: 712x672 once drew them 0 px tall. The
   * stacked grid starts at a 884 px window. 652x912 once switched between
   * the grid and rows on every frame.
   */
  ["the 712x672 window", { width: 712, height: 672 }],
  ["the 732x883 window", { width: 732, height: 883 }],
  ["the 732x884 window", { width: 732, height: 884 }],
  ["the 652x912 window", { width: 652, height: 912 }],
  ["the 320x824 phone", { width: 320, height: 824 }],
] as const

/**
 * The longest labels a row's buttons carry: Printer 2 is paused and resuming,
 * Printer 7 is printing and stopping.
 */
const PENDING = {
  "printer-2": "resume",
  "printer-7": "stop",
} as const

afterEach(() => {
  __setPrinterPendingForStories({})
})

const COUNTS = [4, 5, 6, 7, 8, 9, 10, 12] as const

/**
 * The first printer runs two filaments, the case whose count overflowed. The
 * rest cycle through every shape a card can take.
 */
const buildPrinters = (count: number): PrinterJob[] =>
  Array.from({ length: count }, (_, index) => {
    const printerNumber = index + 1
    const shared = {
      id: `printer-${printerNumber}`,
      name: `Printer ${printerNumber}`,
      jobName: `Sample_Part_${printerNumber}_-_PLA_Basic_-_Printer_${printerNumber}`,
      thumbnailPath: "/plate.png",
      // The widest layer count a long print reaches.
      currentLayer: 888,
      totalLayers: 999,
    }
    if (index === 0) {
      // The longest facts a row carries: a tall print's layers, two days and
      // more left, and two filaments.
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
        // A tall print that failed late: the widest stopped layer.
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
  extraViews = [],
}: {
  width: number
  height: number
  printers: PrinterJob[]
  repaint?: "instant" | "slow"
  shape?: "square" | "round"
  orientation?: 0 | 90 | 180 | 270
  /** A drawer of two views, with its handles at either side. */
  hasViewDrawer?: boolean
  /** A held view, with the 56 px hand-back edges at either side. */
  isViewHeld?: boolean
  /** A view a pull from the right asks for, with its right swipe edge. */
  leftSwipeViewId?: string
  /** More views the panel offers, after Printer Status and the drawer's Clock. */
  extraViews?: { name: string; clientId: string }[]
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
          ...extraViews,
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

/** Half a pixel of slack for subpixel layout. */
const isInside = (inner: Box, outer: Box) =>
  inner.left >= outer.left - 0.5 &&
  inner.right <= outer.right + 0.5 &&
  inner.top >= outer.top - 0.5 &&
  inner.bottom <= outer.bottom + 0.5

const isOverlapping = (first: Box, second: Box) =>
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

/** The box of an element's words, not of the element: a label is a block. */
const textBox = (element: Element) => {
  const range = document.createRange()
  range.selectNodeContents(element)
  return range.getBoundingClientRect()
}

/**
 * A tile label's own word, without the count a row floats on its line: the
 * label's first text node.
 */
const termTextBox = (term: Element) => {
  const word = Array.from(term.childNodes).find(
    (node) =>
      node.nodeType === Node.TEXT_NODE &&
      (node.textContent ?? "").trim() !== "",
  )
  if (!word) {
    return textBox(term)
  }
  const range = document.createRange()
  range.selectNodeContents(word)
  return range.getBoundingClientRect()
}

const drawnWithin = (root: Element, selector: string) =>
  Array.from(root.querySelectorAll(selector)).filter(
    isDrawn,
  )

/** The card's own sections. None of them may touch another. */
const SECTION_SELECTOR = [
  ".printer-plate",
  ".printer-head",
  ".printer-job",
  ".printer-problem",
  ".printer-metrics",
  ".printer-band",
  ".printer-actions",
  ".printer-clear",
].join(", ")

/** Everything a person reads or touches. Each must sit inside its card. */
const PART_SELECTOR = [
  SECTION_SELECTOR,
  ".printer-metric",
  ".printer-action",
  ".printer-state",
  ".printer-percent",
  ".printer-filament-count",
].join(", ")

/** Boxes whose text must not run past their own edge. */
const TEXT_BOX_SELECTOR = [
  ".printer-metric",
  ".printer-filament-button",
  ".printer-band-text",
  ".printer-action",
  ".printer-clear",
].join(", ")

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
        !isInside(block.getBoundingClientRect(), glass),
    )
    .map((block) => `${block.className} leaves the glass`)
  const blockOverlaps = blocks.flatMap((block, index) =>
    blocks
      .slice(index + 1)
      .filter((other) =>
        isOverlapping(
          block.getBoundingClientRect(),
          other.getBoundingClientRect(),
        ),
      )
      .map(() => `card ${index + 1} overlaps another`),
  )
  const cardProblems = Array.from(
    document.querySelectorAll(".printer-card"),
  ).flatMap((card, cardIndex) => {
    const label = `card ${cardIndex + 1}`
    const cardBox = card.getBoundingClientRect()
    const outside = drawnWithin(card, PART_SELECTOR)
      .filter(
        (part) =>
          !isInside(part.getBoundingClientRect(), cardBox),
      )
      .map(
        (part) => `${label}: ${part.className} is outside`,
      )
    /*
     * A fact's value is short, and a clipped one reads as a different number:
     * `173 / 4…` is not `173 / 499`. The values never ellipsize.
     */
    const clippedValues = drawnWithin(
      card,
      ".printer-metric:not(.is-filament) dd span, .printer-metric.is-pending dd span:not(.printer-swatch), .printer-band-remaining, .printer-band-ended span, .printer-percent",
    )
      .filter(
        (value) =>
          value.scrollWidth > value.clientWidth + 1,
      )
      .map(
        (value) =>
          `${label}: "${value.textContent}" is clipped in ${value.className || value.tagName}`,
      )
    // The band clips what it cannot hold, so measure the percentage's text.
    const percentProblems = drawnWithin(
      card,
      ".printer-percent",
    )
      .filter((percent) => {
        const band = percent.closest(".printer-band")
        return (
          band !== null &&
          !isInside(
            textBox(percent),
            band.getBoundingClientRect(),
          )
        )
      })
      .map(
        (percent) =>
          `${label}: "${percent.textContent}" is cut by its band`,
      )
    const overflowing = drawnWithin(card, TEXT_BOX_SELECTOR)
      .filter(
        (box) =>
          box.scrollWidth > box.clientWidth + 1 ||
          box.scrollHeight > box.clientHeight + 1,
      )
      .map(
        (box) =>
          `${label}: ${box.className} overflows its box`,
      )
    const sections = drawnWithin(card, SECTION_SELECTOR)
    const touching = sections.flatMap(
      (section, sectionIndex) =>
        sections
          .slice(sectionIndex + 1)
          .filter(
            (other) =>
              !section.contains(other) &&
              !other.contains(section) &&
              isOverlapping(
                section.getBoundingClientRect(),
                other.getBoundingClientRect(),
              ),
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
    const filamentSummary = card.querySelector(
      ".printer-filament-summary",
    )
    const filamentLabel = filamentBox?.querySelector("dt")
    const filamentProblems =
      filamentBox &&
      filamentCount &&
      isDrawn(filamentBox) &&
      isDrawn(filamentCount)
        ? [
            ...(filamentLabel &&
            isDrawn(filamentLabel) &&
            isOverlapping(
              filamentCount.getBoundingClientRect(),
              termTextBox(filamentLabel),
            )
              ? [
                  `${label}: the filament count covers its label`,
                ]
              : []),
            ...(isInside(
              filamentCount.getBoundingClientRect(),
              filamentBox.getBoundingClientRect(),
            )
              ? []
              : [
                  `${label}: the filament count leaves its box`,
                ]),
            ...(filamentSummary &&
            isDrawn(filamentSummary) &&
            isOverlapping(
              filamentCount.getBoundingClientRect(),
              filamentSummary.getBoundingClientRect(),
            )
              ? [
                  `${label}: the filament count covers the name`,
                ]
              : []),
          ]
        : []
    /*
     * A row's count on the label's line shows whole beside the label, or
     * has moved, whole, below the line the label shows.
     */
    const tally = card.querySelector(
      ".printer-filament-tally",
    )
    const tallyProblems =
      tally && filamentLabel && isDrawn(tally)
        ? (() => {
            const tallyBox = tally.getBoundingClientRect()
            const termBox =
              filamentLabel.getBoundingClientRect()
            if (isInside(tallyBox, termBox)) {
              return isOverlapping(
                tallyBox,
                termTextBox(filamentLabel),
              )
                ? [
                    `${label}: the filament count covers its label`,
                  ]
                : []
            }
            if (isOverlapping(tallyBox, termBox)) {
              return [`${label}: the filament count is cut`]
            }
            // Off its line, the label must clip it out of view.
            return getComputedStyle(filamentLabel)
              .overflowY === "visible"
              ? [
                  `${label}: the filament count shows below its label`,
                ]
              : []
          })()
        : []
    /*
     * The filament's own words: inside the tile, and clear of its label. Each
     * line's box, not its text: a line that ends in an ellipsis draws only
     * what its box holds, and a wrapped line's box holds all of it.
     */
    const filamentLines =
      filamentBox && isDrawn(filamentBox)
        ? drawnWithin(
            filamentBox,
            ".printer-filament-text > span",
          )
        : []
    const filamentTextProblems = filamentLines.flatMap(
      (line) => [
        ...(filamentBox &&
        isInside(
          line.getBoundingClientRect(),
          filamentBox.getBoundingClientRect(),
        )
          ? []
          : [
              `${label}: the filament line "${line.textContent}" leaves its box`,
            ]),
        ...(filamentLabel &&
        isDrawn(filamentLabel) &&
        isOverlapping(
          line.getBoundingClientRect(),
          termTextBox(filamentLabel),
        )
          ? [
              `${label}: the filament line "${line.textContent}" covers its label`,
            ]
          : []),
      ],
    )
    /*
     * The job line is the tap that opens the whole job name and fault, so it
     * must have room and be the thing under a finger at its center.
     */
    const job =
      card.querySelector<HTMLElement>(".printer-job")
    const jobBox = job?.getBoundingClientRect()
    const elementAtJob = jobBox
      ? document.elementFromPoint(
          (jobBox.left + jobBox.right) / 2,
          (jobBox.top + jobBox.bottom) / 2,
        )
      : null
    const jobProblems =
      job && isDrawn(card)
        ? [
            ...(job.offsetWidth >= 32
              ? []
              : [`${label}: the job has no room`]),
            ...(elementAtJob && job.contains(elementAtJob)
              ? []
              : [`${label}: the job cannot be tapped`]),
          ]
        : []
    const plate = card.querySelector(".printer-plate")
    const plateProblems =
      plate &&
      getComputedStyle(plate).display !== "none" &&
      plate.getBoundingClientRect().height < 48
        ? [`${label}: the picture has no room`]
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
    // Layout widths, not screen boxes: a turned panel swaps the two.
    const name =
      card.querySelector<HTMLElement>(".printer-name")
    const nameProblems =
      name && name.offsetWidth >= 40
        ? []
        : [`${label}: the printer's name has no room`]
    // A tile's label is its own word; a tile narrower than it spills it.
    const metricLabelProblems = drawnWithin(
      card,
      ".printer-metric dt",
    )
      .filter((term) => {
        const metric = term.closest(".printer-metric")
        return (
          metric !== null &&
          !isInside(
            termTextBox(term),
            metric.getBoundingClientRect(),
          )
        )
      })
      .map(
        (term) =>
          `${label}: the "${term.textContent}" label leaves its tile`,
      )
    // A tile spills out of a grid too narrow for the facts it holds.
    const metricProblems = drawnWithin(
      card,
      ".printer-metric",
    )
      .filter((metric) => {
        const metrics = metric.closest(".printer-metrics")
        return (
          metrics !== null &&
          !isInside(
            metric.getBoundingClientRect(),
            metrics.getBoundingClientRect(),
          )
        )
      })
      .map(
        (metric) =>
          `${label}: ${metric.className} leaves its grid`,
      )
    return [
      ...tallyProblems,
      ...metricProblems,
      ...metricLabelProblems,
      ...outside,
      ...overflowing,
      ...touching,
      ...filamentProblems,
      ...filamentTextProblems,
      ...plateProblems,
      ...stateProblems,
      ...jobProblems,
      ...clippedValues,
      ...percentProblems,
      ...nameProblems,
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
        // A chip the strip has wrapped wholly out of view is not cut. On
        // a turned panel that may be to either side, so both axes count.
        .filter(
          (chipBox) =>
            isOverlapping(chipBox, stripBox) &&
            !isInside(chipBox, stripBox),
        )
        .map(
          () => "a strip chip is cut by the strip's edge",
        )
    : []
  // A chip the strip shows carries its whole name and state.
  const chipProblems = stripBox
    ? Array.from(
        document.querySelectorAll(".printer-overflow-item"),
      )
        .filter(isDrawn)
        .filter((chip) =>
          isOverlapping(
            chip.getBoundingClientRect(),
            stripBox,
          ),
        )
        .flatMap((chip) => {
          const chipBox = chip.getBoundingClientRect()
          const name = chip.querySelector<HTMLElement>(
            ".printer-overflow-name",
          )
          const state = chip.querySelector(
            ".printer-overflow-state",
          )
          return [
            ...(name && name.offsetWidth < 16
              ? [
                  `the strip chip for ${name.textContent} has no room for its name`,
                ]
              : []),
            ...(state && !isInside(textBox(state), chipBox)
              ? [
                  `the strip chip's "${state.textContent}" leaves the chip`,
                ]
              : []),
            ...(state &&
            state.scrollWidth > state.clientWidth + 1
              ? [
                  `the strip chip's "${state.textContent}" is cut short`,
                ]
              : []),
          ]
        })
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
    ...chipProblems,
    ...roundProblems,
    ...findCoveredControls(),
  ]
}

/**
 * Every drawn control a tap anywhere on it reaches: just inside the middle
 * of each side and at its center, what lies on top is the control or a
 * part of it, not a navigation edge or another control. Not the corners,
 * which a rounded control leaves to what is under it. A hit test, so a turned or round
 * stage needs nothing of its own.
 */
const findCoveredControls = (
  selector = ".printer-status button, .printer-status a",
) =>
  drawnWithin(document.body, selector).flatMap(
    (control) => {
      const box = control.getBoundingClientRect()
      // Words kept only for assistive tech sit in a 1 px box on purpose.
      if (box.width <= 4 || box.height <= 4) {
        return []
      }
      const inset = 1.5
      const centerX = (box.left + box.right) / 2
      const centerY = (box.top + box.bottom) / 2
      const points = [
        { x: centerX, y: box.top + inset },
        { x: centerX, y: box.bottom - inset },
        { x: box.left + inset, y: centerY },
        { x: box.right - inset, y: centerY },
        { x: centerX, y: centerY },
      ]
      return points.flatMap(({ x, y }) => {
        const hit = document.elementFromPoint(x, y)
        return hit && !control.contains(hit)
          ? [
              `a tap at ${Math.round(x)}, ${Math.round(y)} on ${control.className} lands on ${hit.getAttribute("data-castkit-target") ?? hit.className}`,
            ]
          : []
      })
    },
  )

/** The styles that set a word's width on one line. */
const WORD_STYLES = [
  "fontFamily",
  "fontFeatureSettings",
  "fontKerning",
  "fontSize",
  "fontStretch",
  "fontStyle",
  "fontVariant",
  "fontVariationSettings",
  "fontWeight",
  "letterSpacing",
  "textTransform",
] as const

/**
 * A word's width on one line in `parent`'s font and letter spacing, to the
 * fraction of a pixel that layout uses. The measuring span copies those
 * styles and sits on `document.body`, outside the stage, so a turned stage
 * does not change the width and no measured box grows while it is there.
 */
const measureWord = (
  word: string,
  parent: Element | null,
) => {
  if (!parent) {
    return 0
  }
  const style = getComputedStyle(parent)
  const probe = document.createElement("span")
  probe.textContent = word
  for (const property of WORD_STYLES) {
    probe.style[property] = style[property]
  }
  probe.style.position = "fixed"
  probe.style.left = "0"
  probe.style.top = "0"
  probe.style.visibility = "hidden"
  probe.style.whiteSpace = "nowrap"
  document.body.append(probe)
  const { width } = probe.getBoundingClientRect()
  probe.remove()
  return width
}

/**
 * An element's width inside its padding and any scroll bar, to the fraction
 * of a pixel. `clientWidth` would round it to a whole pixel. Chromium gives a
 * content-box element's computed width without its scroll bar already, and a
 * border-box element's with it.
 */
const findContentWidth = (element: Element) => {
  const style = getComputedStyle(element)
  const pixels = (value: string) =>
    Number.parseFloat(value) || 0
  const width = pixels(style.width)
  if (style.boxSizing !== "border-box") {
    return width
  }
  const borders =
    pixels(style.borderLeftWidth) +
    pixels(style.borderRightWidth)
  const scrollBar =
    element instanceof HTMLElement
      ? Math.max(
          0,
          element.offsetWidth -
            element.clientWidth -
            Math.round(borders),
        )
      : 0
  return (
    width -
    borders -
    scrollBar -
    pixels(style.paddingLeft) -
    pixels(style.paddingRight)
  )
}

/**
 * The screen direction from one line to the next for text in `element`,
 * through every turn of its ancestors.
 */
const findLineDirection = (element: Element) => {
  let matrix = new DOMMatrix()
  for (
    let ancestor: Element | null = element;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    const { transform } = getComputedStyle(ancestor)
    if (transform !== "none") {
      matrix = new DOMMatrix(transform).multiply(matrix)
    }
  }
  const { x, y } = matrix.transformPoint(
    new DOMPoint(0, 1, 0, 0),
  )
  const length = Math.hypot(x, y) || 1
  return { x: x / length, y: y / length }
}

/**
 * Whether a word's boxes lie on more than one line. One line can hold several
 * boxes, as when a word mixes left-to-right and right-to-left letters, so the
 * boxes are compared across the lines rather than counted. A panel turns only
 * by quarter turns (`BrowserDeviceSettings.orientation`), so the boxes are
 * square to the lines; at an angle between, such as 45°, the boxes of two
 * lines overlap and a split can be missed.
 */
const isOnSeveralLines = (
  rects: DOMRect[],
  direction: { x: number; y: number },
) => {
  const spans = rects.map((rect) => {
    const center =
      (rect.left + rect.width / 2) * direction.x +
      (rect.top + rect.height / 2) * direction.y
    const extent =
      Math.abs(direction.x) * rect.width +
      Math.abs(direction.y) * rect.height
    return { center, extent }
  })
  return spans.some((span) =>
    spans.some(
      (other) =>
        Math.abs(span.center - other.center) >
        Math.min(span.extent, other.extent) / 2,
    ),
  )
}

/** Layout measures in 64ths of a pixel; a word this close may go either way. */
const LAYOUT_UNIT = 1 / 64

/**
 * The words under `root` that the browser drew across two lines, such as
 * "Filamen" over "ts". A word wider than `wholeWidth`, the most room the
 * layout could give it (`root`'s content width by default), may split:
 * that is the only way to keep it on the glass, so it is not listed. A
 * word measures whole on one line, so a short last piece counts too.
 */
const findSplitWords = (
  root: Element,
  wholeWidth = findContentWidth(root),
) => {
  const split: string[] = []
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  )
  for (
    let node = walker.nextNode();
    node;
    node = walker.nextNode()
  ) {
    const text = node.textContent ?? ""
    for (const match of text.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      // A box for each line, and for each direction run within one.
      const rects = Array.from(
        range.getClientRects(),
      ).filter((rect) => rect.width > 0 && rect.height > 0)
      if (
        isOnSeveralLines(
          rects,
          findLineDirection(node.parentElement ?? root),
        ) &&
        // Within a layout unit of the whole width, rounding decides.
        measureWord(match[0], node.parentElement) <=
          wholeWidth - LAYOUT_UNIT
      ) {
        split.push(match[0])
      }
    }
  }
  return split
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
  )("%i printers: nothing overlaps and nothing leaves its box", async (count) => {
    await mountOnPanel({
      ...panel,
      printers: buildPrinters(count),
    })

    expect(findLayoutProblems()).toEqual([])
  })

  test.each(
    COUNTS,
  )("%i printers: every printer is drawn or named in the strip", async (count) => {
    await mountOnPanel({
      ...panel,
      printers: buildPrinters(count),
    })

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

  test("four printers make a 2×2 grid with the plate beside the facts", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(4),
    })

    const firstCard =
      document.querySelector(".printer-card")
    const plate = firstCard
      ?.querySelector(".printer-plate")
      ?.getBoundingClientRect()
    const body = firstCard
      ?.querySelector(".printer-body")
      ?.getBoundingClientRect()

    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-layout"),
    ).toBe("quad")
    expect(plate?.right).toBeLessThanOrEqual(
      body?.left ?? 0,
    )
  })

  test.each([
    5, 6, 7, 8, 9,
  ])("%i printers are all drawn, one row each", async (count) => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(count),
    })

    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-layout"),
    ).toBe("list")
    expect(drawnPrinterNames()).toHaveLength(count)
    expect(
      document.querySelector(".printer-overflow"),
    ).toBeNull()
  })

  test("ten printers draw nine rows and name the tenth", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(10),
    })

    const strip = document.querySelector(
      ".printer-overflow",
    )

    expect(drawnPrinterNames()).toHaveLength(9)
    expect(strip).toBeVisible()
    expect(strip).toHaveTextContent(
      "+1 more printer ›10Printer 10Preparing",
    )
  })

  test("Pause and Stop stay a fingertip tall in nine rows", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })

    const heights = Array.from(
      document.querySelectorAll(".printer-action"),
    ).map((button) => button.getBoundingClientRect().height)

    expect(heights.length).toBeGreaterThan(0)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(48)
  })
})

/** A job name and a fault both longer than any card can show in full. */
const LONG_JOB_NAME =
  "Very_Long_Multi_Plate_Assembly_With_Many_Parts_-_Plate_3_of_7_-_Matte_PETG_HF_-_0.4_mm_-_Printer_1"
const LONG_FAULT =
  "HMS_0700_2000_0002_0001 — The filament in AMS 1 slot 3 ran out. Load a new spool, then resume the print from the printer or from this panel."

describe("the full job name and fault are a tap away", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test.each([
    4, 9,
  ])("%i printers: a faulted card keeps its name and controls on the card", async (count) => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: LONG_JOB_NAME,
          state: "paused",
          problemText: LONG_FAULT,
        }),
        ...buildPrinters(count).slice(1),
      ],
    })

    expect(findLayoutProblems()).toEqual([])
  })

  test.each([
    4, 9,
  ])("%i printers: tapping a faulted job lists the whole name and fault", async (count) => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: LONG_JOB_NAME,
          state: "paused",
          problemText: LONG_FAULT,
        }),
        ...buildPrinters(count).slice(1),
      ],
    })

    const jobButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-job",
      )
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(jobButton)

    // The list rises into place, so wait for it to finish arriving.
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).toHaveTextContent(LONG_FAULT)
    expect(dialog).toHaveTextContent(
      "Very Long Multi Plate Assembly With Many Parts",
    )
    expect(
      document
        .querySelector(".printer-card")
        ?.getAttribute("data-expanded"),
    ).toBe("false")
  })
})

describe.each([
  [
    "the 1280x720 workbench panel",
    { width: 1280, height: 720 },
  ],
  ["the 480x320 short panel", { width: 480, height: 320 }],
  [
    "the 384x824 narrow window",
    { width: 384, height: 824 },
  ],
] as const)("the +N more strip on %s", (_label, panel) => {
  test("a tap lists every hidden printer, past the chips that fit", async () => {
    const printers = buildPrinters(20)
    await mountOnPanel({ ...panel, printers })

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
})

describe("the layout follows live updates", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test.each([
    4, 9,
  ])("a job name opened with three printers closes when %i arrive", async (count) => {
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
      data: { printers: buildPrinters(count) },
    })

    await expect
      .poll(() => drawnPrinterNames().length)
      .toBe(count)
    expect(
      document.querySelectorAll(
        '.printer-card[data-expanded="true"]',
      ),
    ).toHaveLength(0)
    expect(findLayoutProblems()).toEqual([])
  })

  test("the hidden-printer list follows the strip, and closes when it empties", async () => {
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
    expect(
      document.querySelector("#printer-details-title"),
    ).toHaveTextContent("+1 more printer")

    server.push({
      type: "printers",
      data: { printers: buildPrinters(9) },
    })

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })
})

describe("the details dialog and the keyboard", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test("Enter opens it on Close, Tab stays inside, and Escape returns to the job", async () => {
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
})

describe("the details dialog's motion", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  const openFirstJob = async () => {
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
  }

  const closeButton = () => {
    const button =
      document.querySelector<HTMLButtonElement>(
        '[role="dialog"] .filament-details-close',
      )
    if (!button) {
      throw new Error("The dialog has no Close button.")
    }
    return button
  }

  const dialogBoxAnimation = () => {
    const box = document.querySelector('[role="dialog"]')
    return box ? getComputedStyle(box).animationName : null
  }

  test("an instant panel rises it in and sinks it out before it goes", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
    })
    await openFirstJob()

    expect(dialogBoxAnimation()).toBe(
      "printer-details-enter",
    )

    await userEvent.click(closeButton())

    expect(
      document
        .querySelector(".printer-details-dialog")
        ?.getAttribute("data-closing"),
    ).toBe("true")
    expect(dialogBoxAnimation()).toBe(
      "printer-details-exit",
    )
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })

  test("a slow panel shows and removes it without motion", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(9),
      repaint: "slow",
    })
    await openFirstJob()

    expect(dialogBoxAnimation()).toBe("none")

    await userEvent.click(closeButton())

    expect(
      document.querySelector('[role="dialog"]'),
    ).toBeNull()
  })
})

describe.each([
  ["the 320x320 round panel", 320, 320, "round", 0],
  ["the 448x448 round panel", 448, 448, "round", 0],
  ["the 449x449 round panel", 449, 449, "round", 0],
  ["the 384x384 round panel", 384, 384, "round", 0],
  ["the 421x421 round panel", 421, 421, "round", 0],
  ["the 480x480 round porthole", 480, 480, "round", 0],
  ["the 720x720 round panel", 720, 720, "round", 0],
  ["a 1280x320 window turned 90°", 1280, 320, "square", 90],
  ["a 720x1280 window turned 90°", 720, 1280, "square", 90],
] as const)("Printer Status from four printers on %s", (_label, width, height, shape, orientation) => {
  test.each(
    COUNTS,
  )("%i printers: every control is on the glass", async (count) => {
    await mountOnPanel({
      width,
      height,
      shape,
      orientation,
      printers: buildPrinters(count),
    })

    expect(findLayoutProblems()).toEqual([])
    const drawnCount = drawnPrinterNames().length
    const hiddenCount = document.querySelectorAll(
      ".printer-overflow-name",
    ).length
    expect(drawnCount + hiddenCount).toBe(count)
  })
})

describe("the arrangement settles", () => {
  test.each([
    [640, 900],
    [650, 890],
    [700, 660],
  ])("four printers at %ix%i keep one arrangement", async (width, height) => {
    await mountOnPanel({
      width,
      height,
      printers: buildPrinters(4),
    })
    const view = document.querySelector(".printer-status")
    if (!view) {
      throw new Error("Printer Status did not mount.")
    }
    const layouts: (string | null)[] = []
    const observer = new MutationObserver(() => {
      layouts.push(view.getAttribute("data-layout"))
    })
    observer.observe(view, {
      attributes: true,
      attributeFilter: ["data-layout"],
    })
    await new Promise((resolve) => {
      window.setTimeout(resolve, 400)
    })
    observer.disconnect()

    expect(layouts).toEqual([])
  })
})

describe("two dialogs never stack", () => {
  const WORKBENCH = { width: 1280, height: 720 }

  test("Tab stays in the filament list, and Escape closes only it", async () => {
    await mountOnPanel({
      ...WORKBENCH,
      printers: buildPrinters(12),
    })
    const filamentButton =
      document.querySelector<HTMLButtonElement>(
        ".printer-card .printer-filament-button",
      )
    if (!filamentButton) {
      throw new Error(
        "The first card has no filament button.",
      )
    }
    filamentButton.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    const filamentDialog = document.querySelector(
      "#printer-filament-details",
    )
    await userEvent.tab({ shift: true })
    expect(
      filamentDialog?.contains(document.activeElement),
    ).toBe(true)
    await userEvent.tab()
    expect(
      filamentDialog?.contains(document.activeElement),
    ).toBe(true)

    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    expect(document.activeElement).toBe(filamentButton)
  })

  test("a Stop question holds the keyboard and starts on Keep printing", async () => {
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
})

describe("an empty feed forgets the open dialog", () => {
  test("the hidden-printer list does not come back by itself", async () => {
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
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
      data: { printers: [] },
    })
    await expect
      .poll(() => document.querySelector(".printer-empty"))
      .not.toBeNull()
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
})

describe("the details dialog on a phone", () => {
  test("a long unbroken printer name wraps inside the dialog", async () => {
    const longName = "PrinterLongUnbrokenName".repeat(7)
    await mountOnPanel({
      width: 320,
      height: 824,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: longName,
          jobName: "Fixture_Job_-_PLA_-_Printer 1",
        }),
        ...buildPrinters(4).slice(1),
      ],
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

    const dialog = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    expect(dialog?.scrollWidth).toBeLessThanOrEqual(
      (dialog?.clientWidth ?? 0) + 1,
    )
    expect(dialog).toHaveTextContent(
      "Fixture_Job_-_PLA_-_Printer 1",
    )
  })
})

/** The list rises into place; measure it where it comes to rest. */
const settleDialogMotion = async () => {
  const box = document.querySelector('[role="dialog"]')
  await Promise.all(
    (box?.getAnimations() ?? []).map(
      (animation) => animation.finished,
    ),
  )
}

/** Every hidden printer with a fault long enough to wrap. */
const buildFaultedPrinters = (count: number) =>
  buildPrinters(count).map((printer) => ({
    ...printer,
    state: "paused" as const,
    problemText: LONG_FAULT,
  }))

describe("the hidden-printer list on a turned or round panel", () => {
  test("on a 320x1280 window turned 90°, the last entry scrolls onto the glass", async () => {
    await mountOnPanel({
      width: 320,
      height: 1280,
      orientation: 90,
      printers: buildFaultedPrinters(12),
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

    await settleDialogMotion()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    if (!box) {
      throw new Error("The list did not open.")
    }
    box.scrollTop = box.scrollHeight
    const glass = {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    }
    const entries = box.querySelectorAll(
      ".printer-details-item",
    )
    const lastEntry = entries[entries.length - 1]

    expect(
      isInside(box.getBoundingClientRect(), glass),
    ).toBe(true)
    expect(
      lastEntry &&
        isInside(lastEntry.getBoundingClientRect(), glass),
    ).toBe(true)
  })

  test.each([
    320, 480,
  ])("on a %i px round panel, the list keeps inside the circle", async (size) => {
    await mountOnPanel({
      width: size,
      height: size,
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
    await settleDialogMotion()

    const box = document
      .querySelector('[role="dialog"]')
      ?.getBoundingClientRect()
    const radius = size / 2 + 0.5
    const corners = box
      ? [
          [box.left, box.top],
          [box.right, box.top],
          [box.left, box.bottom],
          [box.right, box.bottom],
        ]
      : []

    expect(corners).toHaveLength(4)
    expect(
      corners.filter(
        ([cornerX = 0, cornerY = 0]) =>
          Math.hypot(
            cornerX - size / 2,
            cornerY - size / 2,
          ) > radius,
      ),
    ).toEqual([])
  })
})

describe("a question about a printer that left", () => {
  test("does not come back when the printer does", async () => {
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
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

    server.push({
      type: "printers",
      data: { printers: buildPrinters(9).slice(1) },
    })
    await expect
      .poll(() => drawnPrinterNames().length)
      .toBe(8)
    server.push({
      type: "printers",
      data: { printers: buildPrinters(9) },
    })
    await expect
      .poll(() => drawnPrinterNames().length)
      .toBe(9)

    expect(
      document.querySelector('[role="dialog"]'),
    ).toBeNull()
  })
})

describe("the tiny-row cutoff", () => {
  test.each([
    448, 449,
  ])("a %i px round panel draws four printers that fit", async (size) => {
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      printers: buildPrinters(4),
    })

    expect(drawnPrinterNames()).toHaveLength(4)
    expect(
      document.querySelector(".printer-overflow"),
    ).toBeNull()
  })
})

describe("a Stop question on a small round panel", () => {
  test("keeps its answers inside the circle and under a finger", async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: buildPrinters(12),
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

    const answers = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".printer-confirm-actions button",
      ),
    )
    const box = document
      .querySelector(".printer-confirm-box")
      ?.getBoundingClientRect()
    const isInCircle = (pointX: number, pointY: number) =>
      Math.hypot(pointX - 160, pointY - 160) <= 160.5

    expect(answers).toHaveLength(2)
    expect(
      box &&
        [
          [box.left, box.top],
          [box.right, box.top],
          [box.left, box.bottom],
          [box.right, box.bottom],
        ].every(([cornerX = 0, cornerY = 0]) =>
          isInCircle(cornerX, cornerY),
        ),
    ).toBe(true)
    expect(
      answers.flatMap((answer) => {
        const answerBox = answer.getBoundingClientRect()
        // 8 px in from the corners: inside the buttons' 12 px rounding.
        return [
          [answerBox.left + 8, answerBox.top + 8],
          [answerBox.right - 8, answerBox.bottom - 8],
        ]
          .filter(
            ([pointX = 0, pointY = 0]) =>
              !isInCircle(pointX, pointY) ||
              !answer.contains(
                document.elementFromPoint(pointX, pointY),
              ),
          )
          .map(() => answer.textContent)
      }),
    ).toEqual([])
  })
})

describe("the hidden-printer list's Close", () => {
  test("stays in view after the list scrolls to its end", async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: buildFaultedPrinters(6),
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Six printers drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    await settleDialogMotion()

    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    if (!box) {
      throw new Error("The list did not open.")
    }
    box.scrollTop = box.scrollHeight
    await userEvent.tab()
    const closeButton = box.querySelector(
      ".filament-details-close",
    )

    expect(box.scrollTop).toBeGreaterThan(0)
    expect(document.activeElement).toBe(closeButton)
    expect(
      closeButton &&
        isInside(
          closeButton.getBoundingClientRect(),
          box.getBoundingClientRect(),
        ),
    ).toBe(true)
  })

  test("a failed printer's details keep the layer it stopped at", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          state: "failed",
          currentLayer: 2236,
          percent: 99,
        }),
        ...buildPrinters(9).slice(1),
      ],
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
      document.querySelector('[role="dialog"]'),
    ).toHaveTextContent("stopped at layer 2236")
  })
})

describe("the stopped layer in a five-printer row", () => {
  test.each([
    0, 90,
  ] as const)("a failed printer near its end keeps its whole layer on a 1280x720 window turned %i°", async (orientation) => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      orientation,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: "Sample_Part_1_-_PLA_Basic_-_Printer_1",
          thumbnailPath: "/plate.png",
          state: "failed",
          currentLayer: 2236,
          totalLayers: 3360,
          percent: 99,
          finishAtMs: Date.now() - 300_000,
        }),
        ...buildPrinters(5).slice(1),
      ],
    })

    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-layout"),
    ).toBe("list")
    expect(
      document.querySelector(
        ".printer-card .printer-band-ended",
      ),
    ).toHaveTextContent("2236")
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("the details dialog on a small round panel", () => {
  test("every entry can scroll fully into view", async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "PrinterLongUnbrokenName".repeat(3),
          jobName: LONG_JOB_NAME,
          state: "paused",
          problemText: LONG_FAULT,
        }),
        ...buildPrinters(4).slice(1),
      ],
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
    await settleDialogMotion()

    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    if (!box) {
      throw new Error("The details did not open.")
    }
    const entries = Array.from(
      box.querySelectorAll(
        ".filament-details-head, .printer-details-item > *",
      ),
    )
    expect(entries.length).toBeGreaterThan(1)
    for (const entry of entries) {
      entry.scrollIntoView({ block: "start" })
      const entryBox = entry.getBoundingClientRect()
      const boxRect = box.getBoundingClientRect()
      // An entry taller than the box shows its top; a shorter one shows whole.
      expect(entryBox.top).toBeGreaterThanOrEqual(
        boxRect.top - 1,
      )
      if (entryBox.height <= box.clientHeight) {
        expect(entryBox.bottom).toBeLessThanOrEqual(
          boxRect.bottom + 1,
        )
      }
      // Nothing else in the box, such as a header pinned above, covers it.
      const hit = document.elementFromPoint(
        (entryBox.left + entryBox.right) / 2,
        entryBox.top + 4,
      )
      expect(hit && entry.contains(hit)).toBe(true)
    }
  })
})

/**
 * A print that failed late last night on its last layer: the longest pair of
 * ended lines beside the widest percentage.
 */
const buildLateFailure = () =>
  buildPrinterJob({
    id: "printer-1",
    name: "Printer 1",
    jobName: "Sample_Part_1_-_PLA_Basic_-_Printer_1",
    thumbnailPath: "/plate.png",
    state: "failed",
    currentLayer: 99999,
    totalLayers: 99999,
    percent: 100,
    finishAtMs: new Date().setHours(0, 0, 0, 0) - 60_000,
  })

/**
 * Where the first row's ended lines are cut, if anywhere. The stopped line
 * must sit whole inside the band. The ended time may give way, but only
 * whole: it is either inside the band or wrapped out of the summary's box.
 */
const findEndedOverflow = () => {
  const band = document.querySelector(
    ".printer-card .printer-band",
  )
  const ended = document.querySelector(
    ".printer-card .printer-band-ended",
  )
  if (!band || !ended || !isDrawn(ended)) {
    return null
  }
  const bandBox = band.getBoundingClientRect()
  const endedBox = ended.getBoundingClientRect()
  const size = `${bandBox.width.toFixed(1)}x${bandBox.height.toFixed(1)} band`
  // The text itself, not its box: a word wider than its box overflows it.
  const isTextShown = (line: Element) => {
    const lineText = textBox(line)
    return (
      isInside(lineText, bandBox) &&
      isInside(lineText, endedBox)
    )
  }
  const [stopped, endedTime] = Array.from(
    ended.querySelectorAll("span"),
  )
  if (!stopped || !isTextShown(stopped)) {
    return `the stopped line is cut in a ${size}`
  }
  const percent = band.querySelector(".printer-percent")
  if (
    percent &&
    isOverlapping(textBox(percent), textBox(stopped))
  ) {
    return `the stopped line runs into the percentage in a ${size}`
  }
  if (!endedTime || !isDrawn(endedTime)) {
    return null
  }
  const isWrappedAway = !isOverlapping(
    textBox(endedTime),
    endedBox,
  )
  return isTextShown(endedTime) || isWrappedAway
    ? null
    : `the ended time is cut in a ${size}`
}

/** Whether a line of the band's text shows whole inside its band. */
const isShownInBand = (line: Element) => {
  const band = line.closest(".printer-band")
  return (
    band !== null &&
    isDrawn(line) &&
    isInside(
      line.getBoundingClientRect(),
      band.getBoundingClientRect(),
    )
  )
}

const nextFrame = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(resolve),
    ),
  )

describe("the ended lines in a short band", () => {
  test.each([
    {
      count: 10,
      across: 660,
      orientation: 0,
      turn: "upright",
    },
    {
      count: 6,
      across: 520,
      orientation: 0,
      turn: "upright",
    },
    {
      count: 7,
      across: 720,
      orientation: 0,
      turn: "upright",
    },
    {
      count: 10,
      across: 660,
      orientation: 90,
      turn: "turned 90°",
    },
  ] as const)("$count printers, $across px across, $turn, fit every band in a sweep of window sizes", async ({
    count,
    across,
    orientation,
  }) => {
    const sizeFor = (along: number) =>
      orientation === 0
        ? { width: along, height: across }
        : { width: across, height: along }
    await mountOnPanel({
      ...sizeFor(1150),
      orientation,
      printers: [
        buildLateFailure(),
        ...buildPrinters(count).slice(1),
      ],
    })
    const problems: string[] = []
    let bandsSeen = 0
    for (let along = 1150; along <= 1300; along += 1) {
      const { width, height } = sizeFor(along)
      await page.viewport(width, height)
      await nextFrame()
      const bandWidth =
        document
          .querySelector(".printer-card .printer-band")
          ?.getBoundingClientRect() ?? null
      const span = Math.max(
        bandWidth?.width ?? 0,
        bandWidth?.height ?? 0,
      )
      if (span >= 176 && span <= 204) {
        bandsSeen += 1
      }
      const overflow = findEndedOverflow()
      if (overflow) {
        problems.push(`${width}x${height}: ${overflow}`)
      }
    }

    expect(bandsSeen).toBeGreaterThan(5)
    expect(problems).toEqual([])
    // A sweep of a hundred window sizes outlasts the default under load.
  }, 90_000)

  test("a round panel with ten printers fits its ended lines at every size", async () => {
    await mountOnPanel({
      width: 1100,
      height: 1100,
      shape: "round",
      printers: [
        buildLateFailure(),
        ...buildPrinters(10).slice(1),
      ],
    })
    const problems: string[] = []
    for (let size = 1100; size <= 1230; size += 1) {
      await page.viewport(size, size)
      await nextFrame()
      const overflow = findEndedOverflow()
      if (overflow) {
        problems.push(`${size}: ${overflow}`)
      }
    }

    expect(problems).toEqual([])
    expect(findLayoutProblems()).toEqual([])
  }, 90_000)

  test("a finished print's short row on a 1280x720 panel keeps the ended time", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(7),
    })
    const finished = document.querySelector(
      '.printer-card[data-state="finished"]',
    )
    const endedTime = finished?.querySelector(
      ".printer-band-ended span + span",
    )

    expect(
      finished?.getBoundingClientRect().height,
    ).toBeLessThan(98)
    expect(endedTime).toHaveTextContent(/^Ended /)
    expect(endedTime && isShownInBand(endedTime)).toBe(true)
    expect(findLayoutProblems()).toEqual([])
  })

  test("a 1280x720 panel with five printers keeps the ended time", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: [
        buildLateFailure(),
        ...buildPrinters(5).slice(1),
      ],
    })

    const endedTime = document.querySelector(
      ".printer-card .printer-band-ended span + span",
    )
    expect(endedTime).toHaveTextContent(/^Ended /)
    expect(endedTime && isShownInBand(endedTime)).toBe(true)
    expect(findEndedOverflow()).toBeNull()
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("the ended lines in a fallback font", () => {
  test.each([
    { count: 5, height: 900 },
    { count: 10, height: 660 },
  ] as const)("$count printers, $height px tall, fit every band without the Outfit font", async ({
    count,
    height,
  }) => {
    // As though Outfit failed to load: the stack's next, wider fonts.
    const fallback = document.createElement("style")
    fallback.textContent = `.printer-status, .printer-status * {
        font-family: "Noto Sans JP", ui-sans-serif, system-ui, Arial, sans-serif !important;
      }`
    document.head.append(fallback)
    try {
      await mountOnPanel({
        width: 761,
        height,
        printers: [
          buildLateFailure(),
          ...buildPrinters(count).slice(1),
        ],
      })
      const problems: string[] = []
      for (let width = 761; width <= 1300; width += 3) {
        await page.viewport(width, height)
        await nextFrame()
        const overflow = findEndedOverflow()
        if (overflow) {
          problems.push(`${width}x${height}: ${overflow}`)
        }
      }

      expect(problems).toEqual([])
    } finally {
      fallback.remove()
    }
  }, 90_000)
})

describe("a fractional percentage", () => {
  test.each([
    { width: 480, height: 660, shape: "square" },
    { width: 320, height: 824, shape: "square" },
    { width: 761, height: 900, shape: "square" },
    { width: 1280, height: 720, shape: "square" },
    { width: 480, height: 480, shape: "round" },
  ] as const)("shows whole and rounded down on a $width x $height $shape panel", async ({
    width,
    height,
    shape,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          jobName: "Sample_Part_1_-_PLA_Basic_-_Printer_1",
          thumbnailPath: "/plate.png",
          percent: 99.99,
        }),
        ...buildPrinters(5).slice(1),
      ],
    })

    expect(
      document.querySelector(
        ".printer-card .printer-percent",
      ),
    ).toHaveTextContent(/^99%$/)
    expect(findLayoutProblems()).toEqual([])
  })
})

const LONG_FILAMENT =
  "Glass Fiber Reinforced High Temperature Polycarbonate"

describe("a long filament name", () => {
  test.each([
    { width: 664, height: 884, count: 4 },
    { width: 1280, height: 720, count: 4 },
    { width: 1280, height: 720, count: 7 },
    { width: 761, height: 900, count: 5 },
    { width: 2560, height: 1440, count: 4 },
  ] as const)("stays in its tile on a $width x $height panel with $count printers", async ({
    width,
    height,
    count,
  }) => {
    const [first, ...rest] = buildPrinters(count)
    await mountOnPanel({
      width,
      height,
      printers: [
        {
          ...first,
          filamentText: `${LONG_FILAMENT} · AMS 1, slot 1`,
          filaments: [
            {
              name: LONG_FILAMENT,
              color: "#1c1c1c",
              location: "AMS 1, slot 1",
            },
            {
              name: "Support for PLA",
              color: "#f1e7d0",
              location: "AMS 2, slot 4",
            },
          ],
        },
        ...rest,
      ],
    })

    expect(findLayoutProblems()).toEqual([])
  })
})

describe("the strip on a small round panel", () => {
  test("twelve preparing printers leave no chip squeezed", async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: buildPrinters(12).map((printer) => ({
        ...printer,
        state: "preparing" as const,
        percent: 0,
      })),
    })

    expect(
      document.querySelector(".printer-overflow-count"),
    ).toHaveTextContent(/more/)
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a summary-only filament feed", () => {
  test("the filament list gives the whole name the grid cuts short", async () => {
    const summary = `${LONG_FILAMENT} · AMS 1, slot 1`
    const [first, ...rest] = buildPrinters(4)
    await mountOnPanel({
      width: 664,
      height: 884,
      printers: [
        {
          ...first,
          filamentText: summary,
          filaments: undefined,
        },
        ...rest,
      ],
    })
    const tile = document.querySelector<HTMLButtonElement>(
      ".printer-card .printer-filament-button",
    )
    if (!tile) {
      throw new Error(
        "The first card has no filament tile.",
      )
    }
    await userEvent.click(tile)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    expect(
      document.querySelector('[role="dialog"]'),
    ).toHaveTextContent(summary)
  })

  test("a long unbroken tray name wraps inside the filament list", async () => {
    const [first, ...rest] = buildPrinters(4)
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: [
        {
          ...first,
          filaments: [
            {
              name: "PLA Matte",
              color: "#1c1c1c",
              location: "TRAY".repeat(25),
            },
          ],
        },
        ...rest,
      ],
    })
    const tile = document.querySelector<HTMLButtonElement>(
      ".printer-card .printer-filament-button",
    )
    if (!tile) {
      throw new Error(
        "The first card has no filament tile.",
      )
    }
    await userEvent.click(tile)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )

    expect(box?.scrollWidth).toBeLessThanOrEqual(
      (box?.clientWidth ?? 0) + 1,
    )
  })
})

describe("long printer names in the strip", () => {
  test("a hidden failed printer's chip still says Failed", async () => {
    await mountOnPanel({
      // A 329 px strip: one Failed chip with a long name just fits.
      width: 393,
      height: 362,
      // Every printer the panel hides has failed, so the first chip is one.
      printers: buildPrinters(12).map((printer, index) => ({
        ...printer,
        name: `Wide North Workshop Carbon Fiber Printer ${index + 1}`,
        ...(index >= 3
          ? {
              state: "failed" as const,
              finishAtMs: Date.now() - 300_000,
            }
          : {}),
      })),
    })
    const strip = document.querySelector(
      ".printer-overflow",
    )
    const firstChip = document.querySelector(
      ".printer-overflow-item",
    )
    const state = firstChip?.querySelector<HTMLElement>(
      ".printer-overflow-state",
    )
    if (!strip || !firstChip || !state) {
      throw new Error("The strip drew no chip.")
    }

    expect(state).toHaveTextContent("Failed")
    expect(
      isInside(
        firstChip.getBoundingClientRect(),
        strip.getBoundingClientRect(),
      ),
    ).toBe(true)
    expect(state.scrollWidth).toBeLessThanOrEqual(
      state.clientWidth + 1,
    )
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a slot list without the active material's name", () => {
  test("the filament list still gives the whole summary", async () => {
    const summary = `${LONG_FILAMENT} · AMS 1, slot 1`
    const [first, ...rest] = buildPrinters(4)
    await mountOnPanel({
      width: 664,
      height: 884,
      printers: [
        {
          ...first,
          filamentText: summary,
          filaments: [
            { color: "#1c2c6c", location: "AMS 1, slot 1" },
          ],
        },
        ...rest,
      ],
    })
    const tile = document.querySelector<HTMLButtonElement>(
      ".printer-card .printer-filament-button",
    )
    if (!tile) {
      throw new Error(
        "The first card has no filament tile.",
      )
    }
    await userEvent.click(tile)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    expect(
      document.querySelector('[role="dialog"]'),
    ).toHaveTextContent(summary)
  })
})

describe("a view too narrow for a row", () => {
  test.each([
    { width: 240, height: 240, shape: "round" },
    { width: 230, height: 824, shape: "square" },
  ] as const)("a $width x $height $shape panel counts every printer and lists them on a tap", async ({
    width,
    height,
    shape,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      printers: buildPrinters(4).map((printer) => ({
        ...printer,
        state: "preparing" as const,
        percent: 0,
      })),
    })

    expect(
      document.querySelectorAll(".printer-card"),
    ).toHaveLength(0)
    expect(
      document.querySelector(".printer-overflow-count"),
    ).toHaveTextContent(/^4 printers/)
    expect(findLayoutProblems()).toEqual([])

    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("The view drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()

    expect(
      document.querySelectorAll(".printer-details-item"),
    ).toHaveLength(4)
  })

  test("from 188 px of content the rows come back with whole state words", async () => {
    await mountOnPanel({
      width: 300,
      height: 300,
      shape: "round",
      printers: buildPrinters(4).map((printer) => ({
        ...printer,
        state: "preparing" as const,
        percent: 0,
      })),
    })

    expect(
      document.querySelectorAll(".printer-card").length,
    ).toBeGreaterThan(0)
    expect(findLayoutProblems()).toEqual([])
  })
})

/**
 * The font a sweep draws in. A fallback font is the stack's next font, as
 * though Outfit failed to load. A wider font adds letter spacing to it, for
 * a machine whose fallback is wider than this one's, such as a CI runner's.
 */
const FALLBACK_FONT_STACK =
  '"Noto Sans JP", ui-sans-serif, system-ui, Arial, sans-serif'

/*
 * The widest font the runner draws: DejaVu Sans, its fallback, with the
 * 0.08 em "a wider font" adds. DejaVu Sans Bold sets "Preparing" at 5.46 em,
 * so 6.18 em with that spacing.
 */
const WIDEST_PREPARING_EM = 6.18

/**
 * "A much wider font" brings the runner's widest font to any machine: the
 * fallback here, with the spacing its nine letters of "Preparing" need to
 * reach 6.18 em. On the runner that is the 0.08 em again; on a machine with
 * a narrower fallback it is more. A fixed spacing would pile onto DejaVu.
 */
const getMuchWiderSpacing = () => {
  const probe = document.createElement("span")
  probe.style.cssText = `position: absolute; font: 700 100px ${FALLBACK_FONT_STACK}; white-space: nowrap`
  probe.textContent = "Preparing"
  document.body.append(probe)
  const em = probe.getBoundingClientRect().width / 100
  probe.remove()
  return `${Math.max(0.08, (WIDEST_PREPARING_EM - em) / 9).toFixed(3)}em`
}

const useTestFont = (
  font:
    | "Outfit"
    | "a fallback font"
    | "a wider font"
    | "a much wider font",
) => {
  if (font === "Outfit") {
    return
  }
  const letterSpacing =
    font === "a much wider font"
      ? getMuchWiderSpacing()
      : font === "a wider font"
        ? "0.08em"
        : "0"
  const style = document.createElement("style")
  style.textContent = `.printer-status, .printer-status * {
      font-family: ${FALLBACK_FONT_STACK} !important;
      letter-spacing: ${letterSpacing} !important;
    }`
  document.head.append(style)
  onTestFinished(() => style.remove())
}

describe("a single printer on a small round panel", () => {
  test.each(
    [240, 289].flatMap((size) =>
      [false, true].flatMap((isViewHeld) =>
        ([0, 90] as const).map((orientation) => ({
          size,
          isViewHeld,
          orientation,
        })),
      ),
    ),
  )("keeps Filaments inside the circle at $size px, held $isViewHeld, turned $orientation°", async ({
    size,
    isViewHeld,
    orientation,
  }) => {
    useTestFont("a wider font")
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
    const { left, right, top, bottom } = button
      .element()
      .getBoundingClientRect()
    const radius = size / 2
    const farthestX = Math.max(
      Math.abs(left - radius),
      Math.abs(right - radius),
    )
    const farthestY = Math.max(
      Math.abs(top - radius),
      Math.abs(bottom - radius),
    )
    // The farthest corner bounds the other three, with half a pixel of subpixel slack.
    expect(
      Math.hypot(farthestX, farthestY),
    ).toBeLessThanOrEqual(radius + 0.5)
    await button.click()
    await expect
      .element(
        page.getByRole("dialog", {
          name: "Filaments in this print",
        }),
      )
      .toBeVisible()
  })
})

/**
 * A job with the widest Layer and Finishes a row can be handed: a five-digit
 * layer count, and a finish late on a weekday, or on the 28th of next month,
 * a two-digit day.
 */
const buildWidestFacts = ({
  finishes,
  state,
}: {
  finishes: "a weekday" | "a date"
  state: "printing" | "preparing"
}) => {
  const finish = new Date()
  if (finishes === "a weekday") {
    finish.setDate(finish.getDate() + 5)
  } else {
    finish.setMonth(finish.getMonth() + 1, 28)
  }
  finish.setHours(22, 59, 0, 0)
  const [first] = buildPrinters(1)
  return {
    ...first,
    state,
    currentLayer: 99998,
    totalLayers: 99999,
    finishAtMs: finish.getTime(),
  }
}

describe("the widest facts in a row", () => {
  test.each([
    {
      finishes: "a weekday",
      state: "printing",
      font: "Outfit",
      shape: "square",
      count: 5,
      height: 900,
    },
    {
      finishes: "a date",
      state: "printing",
      font: "Outfit",
      shape: "square",
      count: 5,
      height: 900,
    },
    {
      finishes: "a date",
      state: "printing",
      font: "Outfit",
      shape: "square",
      count: 4,
      height: 720,
    },
    {
      finishes: "a date",
      state: "preparing",
      font: "a fallback font",
      shape: "square",
      count: 4,
      height: 720,
    },
    {
      finishes: "a date",
      state: "preparing",
      font: "a fallback font",
      shape: "square",
      count: 5,
      height: 900,
    },
    {
      finishes: "a date",
      state: "printing",
      font: "Outfit",
      shape: "round",
      count: 5,
      height: 0,
    },
    {
      finishes: "a date",
      state: "preparing",
      font: "a wider font",
      shape: "square",
      count: 4,
      height: 720,
    },
    {
      finishes: "a date",
      state: "preparing",
      font: "a wider font",
      shape: "square",
      count: 5,
      height: 900,
    },
  ] as const)("$count printers, $state, finishing on $finishes in $font, keep every tile, label and state word whole on a $shape panel", async ({
    finishes,
    state,
    font,
    shape,
    count,
    height,
  }) => {
    useTestFont(font)
    // A round panel insets its view, so it folds at a wider outer size.
    const sizes =
      shape === "square"
        ? { from: 1101, to: 1500 }
        : { from: 1490, to: 1950 }
    const sizeFor = (along: number) =>
      shape === "square"
        ? { width: along, height }
        : { width: along, height: along }
    await mountOnPanel({
      ...sizeFor(sizes.from),
      shape,
      printers: [
        buildWidestFacts({ finishes, state }),
        ...buildPrinters(count).slice(1),
      ],
    })
    const problems: string[] = []
    let metricsSeen = 0
    for (
      let along = sizes.from;
      along <= sizes.to;
      along += 3
    ) {
      const size = sizeFor(along)
      await page.viewport(size.width, size.height)
      await nextFrame()
      if (
        isDrawn(
          document.querySelector(
            ".printer-card .printer-metrics",
          ) ?? document.body,
        )
      ) {
        metricsSeen += 1
      }
      problems.push(
        ...findLayoutProblems().map(
          (problem) =>
            `${size.width}x${size.height}: ${problem}`,
        ),
      )
    }

    // A fallback font folds the facts over more of the sweep.
    expect(metricsSeen).toBeGreaterThan(50)
    expect(problems).toEqual([])
    // A sweep of over a hundred window sizes outlasts the default under load.
  }, 90_000)
})

describe("the facts a compact row drops", () => {
  test("a tap on the job gives the layer, the finish time and the filament", async () => {
    const [first, ...rest] = buildPrinters(5)
    await mountOnPanel({
      width: 1080,
      height: 720,
      printers: [
        {
          ...first,
          filamentText: "PLA Matte · AMS 3 slot 3",
        },
        ...rest,
      ],
    })
    const card = document.querySelector(".printer-card")
    const metrics = card?.querySelector(".printer-metrics")
    // The row is narrow enough to drop its three fact tiles.
    expect(metrics && isDrawn(metrics)).toBe(false)
    const jobButton =
      card?.querySelector<HTMLButtonElement>(".printer-job")
    if (!jobButton) {
      throw new Error("The first card has no job button.")
    }
    await userEvent.click(jobButton)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const dialog = document.querySelector('[role="dialog"]')

    expect(dialog).toHaveTextContent("Layer 2236 / 3360")
    expect(dialog).toHaveTextContent("Finishes")
    expect(dialog).toHaveTextContent(
      "PLA Matte · AMS 3, slot 3",
    )
    expect(dialog).toHaveTextContent(
      "Support for PLA · AMS 1, slot 1",
    )
    // A slot already says the summary, so it is not given twice.
    expect(dialog).not.toHaveTextContent(
      "PLA Matte · AMS 3 slot 3",
    )
  })

  test("a narrow row's details give the nozzle, the end, and each slot's brand", async () => {
    const [first, ...rest] = buildPrinters(5)
    await mountOnPanel({
      width: 480,
      height: 320,
      printers: [
        {
          ...first,
          state: "failed",
          percent: 47,
          currentLayer: 25,
          finishAtMs: Date.now() - 300_000,
        },
        {
          ...rest[0],
          state: "printing",
          remainingMinutes: 87,
          finishAtMs: Date.now() + 95 * 60_000,
          filaments: [
            {
              name: "PLA Matte",
              brand: "Bambu",
              color: "#1c1c1c",
              location: "AMS 1, slot 1",
            },
            {
              name: "PLA Silk Dual",
              color: "#ff0000",
              extraColors: ["#0000ff"],
              location: "AMS 1, slot 2",
            },
          ],
        },
        ...rest.slice(1),
      ],
    })
    const openDetails = async (index: number) => {
      const jobButton =
        document.querySelectorAll<HTMLButtonElement>(
          ".printer-card .printer-job",
        )[index]
      if (!jobButton) {
        throw new Error(
          `Card ${index + 1} has no job button.`,
        )
      }
      await userEvent.click(jobButton)
      await expect
        .element(page.getByRole("dialog"))
        .toBeVisible()
      return document.querySelector('[role="dialog"]')
    }

    const failed = await openDetails(0)
    expect(failed).toHaveTextContent(
      "Failed · 47% · stopped at layer 25",
    )
    expect(failed).toHaveTextContent("Ended")
    expect(failed).toHaveTextContent(
      "0.4 mm hardened steel",
    )
    await userEvent.keyboard("{Escape}")
    await expect
      .element(page.getByRole("dialog"))
      .not.toBeInTheDocument()

    const printing = await openDetails(1)
    expect(printing).toHaveTextContent(
      "PLA Matte · AMS 1, slot 1 · Bambu",
    )
    // The feed's time left, which the narrow band drops, and the finish.
    expect(printing).toHaveTextContent("1h 27m left")
    expect(printing).toHaveTextContent("Finishes")
    // The summary and each slot keep a swatch, with every color it carries.
    const swatches = Array.from(
      printing?.querySelectorAll(
        ".printer-details-swatch",
      ) ?? [],
    )
    expect(swatches).toHaveLength(3)
    const dualColors = Array.from(
      swatches[2]?.querySelectorAll<HTMLElement>("*") ?? [],
    )
      .map((part) => part.style.background)
      .join(" ")
    expect(dualColors).toMatch(/0, 0, 255|#0000ff/i)
  })

  test("a job named only for its printer gives that name once", async () => {
    const [first, ...rest] = buildPrinters(5)
    await mountOnPanel({
      width: 480,
      height: 320,
      printers: [
        { ...first, jobName: "Printer_1" },
        ...rest,
      ],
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
    const text =
      document.querySelector('[role="dialog"]')
        ?.textContent ?? ""

    expect(text.split("Printer_1")).toHaveLength(2)
  })

  test("the hidden-printer list gives each hidden printer's layer", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(12).map((printer) => ({
        ...printer,
        state: "printing",
        currentLayer: 888,
        problemText: undefined,
      })),
    })
    const strip = document.querySelector<HTMLElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Twelve printers draw no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    const progress = Array.from(
      document.querySelectorAll(
        '[role="dialog"] .printer-details-progress',
      ),
    ).map((line) => line.textContent)

    expect(progress).toEqual([
      expect.stringContaining("Layer 888 / 999"),
      expect.stringContaining("Layer 888 / 999"),
      expect.stringContaining("Layer 888 / 999"),
    ])
  })
})

describe("a filament count", () => {
  test.each([
    { count: 16, font: "Outfit" },
    { count: 16, font: "a wider font" },
    { count: 2, font: "a wider font" },
  ] as const)("of $count never covers its label in $font, in a sweep of window sizes", async ({
    count: filamentCount,
    font,
  }) => {
    useTestFont(font)
    const [first, ...rest] = buildPrinters(5)
    const filaments = Array.from(
      { length: filamentCount },
      (_, index) => ({
        name: "PLA Basic",
        color: "#1c1c1c",
        location: `AMS ${Math.floor(index / 4) + 1}, slot ${(index % 4) + 1}`,
      }),
    )
    await mountOnPanel({
      width: 1101,
      height: 900,
      printers: [
        {
          ...first,
          currentLayer: 888,
          totalLayers: 999,
          finishAtMs: Date.now() + 60 * 60_000,
          filaments,
        },
        ...rest,
      ],
    })
    const problems: string[] = []
    let countsSeen = 0
    for (let width = 1101; width <= 1500; width += 3) {
      await page.viewport(width, 900)
      await nextFrame()
      const count = document.querySelector(
        ".printer-card .printer-filament-tally",
      )
      const term = count?.closest("dt")
      if (
        count &&
        term &&
        isDrawn(count) &&
        isInside(
          count.getBoundingClientRect(),
          term.getBoundingClientRect(),
        )
      ) {
        countsSeen += 1
      }
      problems.push(
        ...findLayoutProblems().map(
          (problem) => `${width}x900: ${problem}`,
        ),
      )
    }

    // The count shows once the tile has room for it, and covers nothing.
    expect(countsSeen).toBeGreaterThan(10)
    expect(problems).toEqual([])
  }, 90_000)
})

const areFactsDrawn = () => {
  const metrics = document.querySelector(
    ".printer-card .printer-metrics",
  )
  return metrics !== null && isDrawn(metrics)
}

describe("when a row draws its facts", () => {
  test.each([
    { width: 1111, height: 712, isDrawn: false },
    { width: 1113, height: 712, isDrawn: true },
    { width: 1280, height: 720, isDrawn: true },
  ] as const)("$width x $height: the facts are drawn is $isDrawn", async ({
    width,
    height,
    isDrawn: isExpected,
  }) => {
    await mountOnPanel({
      width,
      height,
      printers: buildPrinters(5),
    })

    expect(areFactsDrawn()).toBe(isExpected)
    expect(findLayoutProblems()).toEqual([])
  })

  test("a state word the facts would cut folds them, in any font", async () => {
    // A wider state word than any font draws, so no fixed width can hold it.
    const wide = document.createElement("style")
    wide.textContent = `.printer-state-label { letter-spacing: 20px; }`
    document.head.append(wide)
    onTestFinished(() => wide.remove())
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(5),
    })
    await nextFrame()

    expect(areFactsDrawn()).toBe(false)
    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-is-folded"),
    ).toBe("true")
    expect(findLayoutProblems()).toEqual([])

    // Without the wide word, a wider view tries the facts again.
    wide.remove()
    await page.viewport(1290, 720)
    await nextFrame()
    expect(areFactsDrawn()).toBe(true)
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a long fault in the 2×2 grid", () => {
  test.each([
    { width: 1280, height: 720 },
    { width: 664, height: 884 },
  ] as const)("shows two whole lines and no third on a $width x $height panel", async ({
    width,
    height,
  }) => {
    const [first, ...rest] = buildPrinters(4)
    await mountOnPanel({
      width,
      height,
      printers: [
        {
          ...first,
          state: "paused",
          problemText:
            "Printer reports: HMS_0700_2000_0002_0001 AMS 1 slot 3 ran out; HMS_0300_1A00_0002_0001 nozzle temperature is abnormal; HMS_0C00_0300_0003_0008 the first layer inspection found a possible defect; HMS_0500_0400_0002_0012 the build plate is not placed",
        },
        ...rest,
      ],
    })
    const problem = document.querySelector<HTMLElement>(
      ".printer-card .printer-problem",
    )
    const text = problem?.querySelector<HTMLElement>(
      ".printer-problem-text",
    )
    if (!problem || !text) {
      throw new Error("The first card shows no fault.")
    }
    const problemBox = problem.getBoundingClientRect()
    const paddingBottom = Number.parseFloat(
      getComputedStyle(problem).paddingBottom,
    )
    const lineHeight = Number.parseFloat(
      getComputedStyle(text).lineHeight,
    )

    // The clamp ends inside the box's padding, never in it.
    expect(
      text.getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(
      problemBox.bottom - paddingBottom + 0.5,
    )
    expect(text.clientHeight).toBeLessThanOrEqual(
      lineHeight * 2 + 0.5,
    )
  })
})

describe("a feed with only the active filament", () => {
  test("the details keep its color", async () => {
    const [first, ...rest] = buildPrinters(5)
    await mountOnPanel({
      width: 480,
      height: 320,
      printers: [
        {
          ...first,
          filamentText: "PLA · AMS 1 slot 1",
          filamentColor: "#eb3f17",
          filaments: undefined,
        },
        ...rest,
      ],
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
    const swatch = document.querySelector<HTMLElement>(
      '[role="dialog"] .printer-details-swatch .fss-swatch',
    )
    // A one-color swatch paints its color from a custom property.
    const colors =
      swatch?.style.getPropertyValue("--c") ?? ""

    expect(
      document.querySelector('[role="dialog"]'),
    ).toHaveTextContent("PLA · AMS 1 slot 1")
    expect(colors).toMatch(/235,? 63,? 23|#eb3f17/i)
  })
})

describe("the end time in the 2×2 grid", () => {
  test.each([
    "Outfit",
    "a fallback font",
    "a wider font",
  ] as const)("shows whole or not at all on a 664 x 884 panel in %s", async (font) => {
    useTestFont(font)
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(10, 58, 0, 0)
    await mountOnPanel({
      width: 664,
      height: 884,
      printers: [
        {
          ...buildLateFailure(),
          finishAtMs: yesterday.getTime(),
        },
        ...buildPrinters(4).slice(1),
      ],
    })

    expect(
      document
        .querySelector(".printer-status")
        ?.getAttribute("data-layout"),
    ).toBe("quad")
    expect(findEndedOverflow()).toBeNull()
  })
})

describe("the folded facts after a height change", () => {
  test("come back when the view returns to its height", async () => {
    await mountOnPanel({
      width: 1120,
      height: 350,
      printers: [
        buildWidestFacts({
          finishes: "a date",
          state: "preparing",
        }),
        ...buildPrinters(5).slice(1),
      ],
    })
    await nextFrame()
    const isDrawnAtFirst = areFactsDrawn()
    expect(findLayoutProblems()).toEqual([])

    await page.viewport(1120, 1200)
    await nextFrame()
    expect(findLayoutProblems()).toEqual([])

    await page.viewport(1120, 350)
    await nextFrame()
    expect(areFactsDrawn()).toBe(isDrawnAtFirst)
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a slot that says the summary but brings no color", () => {
  test("keeps the feed's active color in the details", async () => {
    const [first, ...rest] = buildPrinters(5)
    await mountOnPanel({
      width: 480,
      height: 320,
      printers: [
        {
          ...first,
          filamentText: "PLA · AMS 1 slot 1",
          filamentColor: "#eb3f17",
          filaments: [
            { name: "PLA", location: "AMS 1 slot 1" },
          ],
        },
        ...rest,
      ],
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
    const swatches = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="dialog"] .printer-details-swatch .fss-swatch',
      ),
    )

    // One line: the slot says the summary, in the feed's color.
    expect(swatches).toHaveLength(1)
    expect(
      swatches[0]?.style.getPropertyValue("--c"),
    ).toMatch(/235,? 63,? 23|#eb3f17/i)
  })
})

describe("the folded facts after a font loads", () => {
  test.each([
    { from: "wide", to: "narrow", isDrawnAfter: true },
    { from: "narrow", to: "wide", isDrawnAfter: false },
  ] as const)("a $from state word that turns $to checks the rows again", async ({
    from,
    to,
    isDrawnAfter,
  }) => {
    // A wide state word stands in for a font whose words are wider.
    const wide = document.createElement("style")
    wide.textContent = `.printer-state-label { letter-spacing: 20px; }`
    onTestFinished(() => wide.remove())
    if (from === "wide") {
      document.head.append(wide)
    }
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(5),
    })
    await nextFrame()
    expect(areFactsDrawn()).toBe(from !== "wide")

    if (to === "wide") {
      document.head.append(wide)
    } else {
      wide.remove()
    }
    // What the browser fires once a font face finishes loading.
    document.fonts.dispatchEvent(new Event("loadingdone"))
    await nextFrame()

    expect(areFactsDrawn()).toBe(isDrawnAfter)
    expect(findLayoutProblems()).toEqual([])
  })
})

/*
 * The Linux WebKit touch adapter cancels the native touch scroll and replays
 * the finger as pointer events, so the list must scroll from those alone.
 * WebKit also accepts pointer capture without keeping later events on the
 * box, which the stubbed capture reproduces.
 */
const dragWithAdapter = ({
  from,
  to,
}: {
  from: { x: number; y: number }
  to: { x: number; y: number }
}) => {
  const capture = vi
    .spyOn(Element.prototype, "setPointerCapture")
    .mockImplementation(() => {})
  onTestFinished(() => capture.mockRestore())
  onTestFinished(installTouchPointerFallback())
  const target = document.elementFromPoint(from.x, from.y)
  if (!target) {
    throw new Error("Nothing lies under the finger.")
  }
  const touchEvent = (
    type: string,
    point: { x: number; y: number },
  ) =>
    target.dispatchEvent(
      new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        changedTouches: [
          new Touch({
            identifier: 7,
            target,
            clientX: point.x,
            clientY: point.y,
          }),
        ],
      }),
    )
  const pointer = (point: { x: number; y: number }) => ({
    pointerId: 2,
    pointerType: "touch",
    clientX: point.x,
    clientY: point.y,
  })
  target.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      ...pointer(from),
    }),
  )
  touchEvent("touchstart", from)
  const steps = 6
  Array.from({ length: steps }, (_, index) => ({
    x: from.x + ((to.x - from.x) * (index + 1)) / steps,
    y: from.y + ((to.y - from.y) * (index + 1)) / steps,
  })).forEach((point) => {
    document.body.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        ...pointer(point),
      }),
    )
    touchEvent("touchmove", point)
  })
  document.body.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      ...pointer(to),
    }),
  )
  touchEvent("touchend", to)
  return target
}

describe("a finger drag in the hidden-printer list", () => {
  test.each([
    {
      name: "a 320x320 round panel",
      width: 320,
      height: 320,
      shape: "round" as const,
      orientation: 0 as const,
      from: { x: 160, y: 250 },
      to: { x: 160, y: 90 },
    },
    {
      name: "a 320x1280 window turned 90°",
      width: 320,
      height: 1280,
      orientation: 90 as const,
      from: { x: 60, y: 640 },
      to: { x: 220, y: 640 },
    },
    {
      name: "a 320x1280 window turned 270°",
      width: 320,
      height: 1280,
      orientation: 270 as const,
      from: { x: 260, y: 640 },
      to: { x: 100, y: 640 },
    },
  ])("on $name, scrolls the list with the WebKit touch adapter", async ({
    width,
    height,
    shape,
    orientation,
    from,
    to,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      orientation,
      printers: buildFaultedPrinters(12),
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
    await settleDialogMotion()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    if (!box) {
      throw new Error("The list did not open.")
    }
    const travel = Math.hypot(to.x - from.x, to.y - from.y)
    const room = box.scrollHeight - box.clientHeight

    expect(room).toBeGreaterThan(travel)
    expect(
      box.contains(dragWithAdapter({ from, to })),
    ).toBe(true)
    expect(box.scrollTop).toBeGreaterThan(travel - 10)
    expect(box.scrollTop).toBeLessThan(travel + 10)
    expect(page.getByRole("dialog").element()).toBeVisible()
  })
})

/**
 * A point where the element, or a part of it, is what lies on top, so a
 * release there lands on it: the center for most, but an edge for a
 * backdrop, whose center the box covers.
 */
const findPointOn = (element: Element) => {
  const bounds = element.getBoundingClientRect()
  const candidates = [
    {
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    },
    ...Array.from({ length: 19 }, (_, index) => ({
      x: bounds.left + (bounds.width * (index + 1)) / 20,
      y: bounds.top + bounds.height / 2,
    })),
    ...Array.from({ length: 19 }, (_, index) => ({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + (bounds.height * (index + 1)) / 20,
    })),
  ]
  const hits = candidates.map((point) => ({
    point,
    hit: document.elementFromPoint(point.x, point.y),
  }))
  // The element itself first, so a backdrop is not hit through its box.
  const point = (
    hits.find(({ hit }) => hit === element) ??
    hits.find(({ hit }) => element.contains(hit))
  )?.point
  if (!point) {
    throw new Error("No point lands on the element.")
  }
  return { clientX: point.x, clientY: point.y }
}

describe("the hidden-printer list and a press that moves", () => {
  const openList = async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      printers: buildFaultedPrinters(12),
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
    await settleDialogMotion()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    const overlay = box?.parentElement
    if (!box || !overlay) {
      throw new Error("The list did not open.")
    }
    return { box, overlay }
  }

  /*
   * Chromium sends the click of a press that moved to the nearest parent
   * of where it began and ended. Pressed in the list and released on the
   * backdrop, that parent is the backdrop itself.
   */
  const mouseGesture = ({
    from,
    to,
    button = 0,
  }: {
    from: Element
    to: Element
    button?: number
  }) => {
    const mouse = {
      pointerId: 1,
      pointerType: "mouse",
      button,
    }
    from.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        ...mouse,
        ...findPointOn(from),
      }),
    )
    to.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        ...mouse,
        ...findPointOn(to),
      }),
    )
    if (button === 0) {
      to.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          detail: 1,
        }),
      )
    } else {
      to.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          button,
        }),
      )
    }
  }

  test("a mouse pressed in the list and released on the backdrop keeps the list open", async () => {
    const { box, overlay } = await openList()
    const entry = box.querySelector(".printer-details-item")
    if (!entry) {
      throw new Error("The list has no entries.")
    }
    mouseGesture({ from: entry, to: overlay })

    // Longer than the close's motion and its 400 ms fallback.
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(overlay.dataset.closing).toBeUndefined()
    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
  })

  test("a mouse pressed and released on the backdrop still closes the list", async () => {
    const { overlay } = await openList()
    mouseGesture({ from: overlay, to: overlay })

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })

  test("a right-click on the backdrop keeps the list open", async () => {
    const { box, overlay } = await openList()
    mouseGesture({ from: overlay, to: overlay, button: 2 })

    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(overlay.dataset.closing).toBeUndefined()
    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
  })

  test("after a finger drag from Close, Enter still closes the list", async () => {
    const { box } = await openList()
    const closeButton =
      box.querySelector<HTMLButtonElement>(
        ".filament-details-close",
      )
    if (!closeButton) {
      throw new Error("The list has no Close.")
    }
    const bounds = closeButton.getBoundingClientRect()
    const from = {
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    }
    dragWithAdapter({
      from,
      to: { x: from.x, y: from.y - 65 },
    })

    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
    closeButton.focus()
    await userEvent.keyboard("{Enter}")

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })
})

const FONTS = [
  "Outfit",
  "a fallback font",
  "a wider font",
  "a much wider font",
] as const

/**
 * Every drawn word whose end is cut, to the fraction of a pixel: the words'
 * own box against the element's, each along its longer side, so a turned
 * stage measures the same. `scrollWidth` rounds and misses a 0.4 px cut.
 */
const findCutWords = (selector: string) =>
  drawnWithin(document.body, selector)
    .filter((word) => {
      const words = textBox(word)
      const box = word.getBoundingClientRect()
      // Words kept only for assistive tech sit in a 1 px box on purpose.
      if (Math.max(box.width, box.height) <= 1) {
        return false
      }
      return (
        Math.max(words.width, words.height) >
        Math.max(box.width, box.height) + 0.1
      )
    })
    .map((word) => word.textContent)

/** Every printer, mounted once, then measured at each width in turn. */
const sweepWidths = async ({
  widths,
  height,
  printers,
  findProblems,
  isViewHeld = false,
}: {
  widths: readonly number[]
  height: number
  printers: PrinterJob[]
  findProblems: () => string[]
  isViewHeld?: boolean
}) => {
  const [firstWidth = 0] = widths
  await mountOnPanel({
    width: firstWidth,
    height,
    printers,
    isViewHeld,
  })
  const problems: string[] = []
  for (const width of widths) {
    await page.viewport(width, height)
    await nextFrame()
    problems.push(
      ...findProblems().map(
        (problem) => `${width}x${height}: ${problem}`,
      ),
    )
  }
  return problems
}

describe("a narrow row's state word", () => {
  test.each(
    FONTS,
  )("in %s, a narrow row never cuts Preparing", async (font) => {
    useTestFont(font)
    const problems = await sweepWidths({
      widths: [
        188, 200, 220, 240, 260, 289, 300, 301, 340, 388,
        389, 410, 441, 480, 560, 640, 708, 760,
      ],
      height: 824,
      printers: buildPrinters(10).map((printer) => ({
        ...printer,
        state: "preparing" as const,
        percent: 0,
      })),
      findProblems: () => [
        ...findCutWords(
          ".printer-card .printer-state-label",
        ).map((word) => `"${word}" is cut`),
        ...findLayoutProblems(),
      ],
    })

    expect(problems).toEqual([])
  })
})

describe("a held view's narrow rows", () => {
  const PREPARING = buildPrinters(10).map((printer) => ({
    ...printer,
    state: "preparing" as const,
    percent: 0,
  }))

  test.each(
    FONTS,
  )("in %s, the hand-back edges' padding cuts no state word and no strip label", async (font) => {
    useTestFont(font)
    const problems = await sweepWidths({
      widths: [
        188, 200, 220, 240, 260, 289, 300, 301, 340, 388,
        389, 410, 441, 480, 560, 640, 708, 760,
      ],
      height: 824,
      isViewHeld: true,
      printers: PREPARING,
      findProblems: () => [
        ...findCutWords(
          ".printer-card .printer-state-label",
        ).map((word) => `"${word}" is cut`),
        ...findLayoutProblems(),
        ...findCoveredControls(),
      ],
    })

    expect(problems).toEqual([])
  })

  test.each(
    FONTS.flatMap((font) =>
      [240, 289, 320, 360].map((size) => ({ font, size })),
    ),
  )("in $font on a held $size px round panel, nothing is cut or covered", async ({
    font,
    size,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      isViewHeld: true,
      printers: PREPARING,
    })

    expect([
      ...findCutWords(
        ".printer-card .printer-state-label",
      ).map((word) => `"${word}" is cut`),
      ...findLayoutProblems(),
      ...findCoveredControls(),
    ]).toEqual([])
  })
})

describe("a narrow row's percentage", () => {
  test.each(
    FONTS,
  )("in %s, a full percentage stays inside a narrow band", async (font) => {
    useTestFont(font)
    const problems = await sweepWidths({
      widths: [301, 340, 384, 389, 441, 560, 708],
      height: 824,
      printers: buildPrinters(10).map((printer, index) =>
        index === 2
          ? {
              ...printer,
              state: "finished" as const,
              percent: 100,
            }
          : printer,
      ),
      findProblems: findLayoutProblems,
    })

    expect(problems).toEqual([])
  })
})

describe("a strip chip's state", () => {
  test.each(
    FONTS.flatMap((font) =>
      [
        {
          width: 457,
          height: 457,
          shape: "round",
          orientation: 0,
        },
        {
          width: 457,
          height: 457,
          shape: "round",
          orientation: 270,
        },
        {
          width: 458,
          height: 458,
          shape: "round",
          orientation: 0,
        },
        {
          width: 499,
          height: 499,
          shape: "round",
          orientation: 0,
        },
        {
          width: 500,
          height: 500,
          shape: "round",
          orientation: 270,
        },
        {
          width: 480,
          height: 480,
          shape: "round",
          orientation: 270,
        },
        {
          width: 480,
          height: 480,
          shape: "round",
          orientation: 0,
        },
        {
          width: 720,
          height: 720,
          shape: "round",
          orientation: 0,
        },
        {
          width: 384,
          height: 824,
          shape: "square",
          orientation: 0,
        },
        {
          width: 1280,
          height: 720,
          shape: "square",
          orientation: 0,
        },
      ].map((panel) => ({ font, ...panel }) as const),
    ),
  )("in $font, on a $width x $height $shape panel turned $orientation°, a drawn chip never cuts its state", async ({
    font,
    width,
    height,
    shape,
    orientation,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width,
      height,
      shape: shape as "round" | "square",
      orientation: orientation as 0 | 270,
      printers: buildPrinters(12).map((printer) => ({
        ...printer,
        state: "preparing" as const,
        percent: 0,
      })),
    })
    await nextFrame()

    expect(
      document.querySelector(".printer-overflow"),
    ).not.toBeNull()
    expect(
      findCutWords(
        ".printer-overflow-item .printer-overflow-state",
      ),
    ).toEqual([])
  })
})

describe("a small round panel's state word", () => {
  test.each(
    FONTS.flatMap((font) =>
      ([0, 90, 270] as const).map((orientation) => ({
        font,
        orientation,
      })),
    ),
  )("in $font on a 289 px round panel turned $orientation°, no drawn row cuts its state", async ({
    font,
    orientation,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width: 289,
      height: 289,
      shape: "round",
      orientation,
      printers: buildPrinters(12).map((printer, index) =>
        index === 0
          ? {
              ...printer,
              state: "preparing" as const,
              percent: 0,
            }
          : printer,
      ),
    })
    await nextFrame()

    expect(
      findCutWords(".printer-card .printer-state-label"),
    ).toEqual([])
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a pending button in a row", () => {
  test.each(
    FONTS,
  )("in %s, says Resuming… and Stopping… without cutting a word", async (font) => {
    useTestFont(font)
    const problems = await sweepWidths({
      widths: [709, 761, 900, 1049, 1101, 1280, 1500],
      height: 720,
      printers: buildPrinters(9),
      findProblems: () => [
        ...findCutWords(
          ".printer-card .printer-action-label, .printer-card .printer-clear",
        ).map((word) => `"${word}" is cut`),
        ...findLayoutProblems(),
      ],
    })

    expect(problems).toEqual([])
    expect(
      page
        .getByRole("button", { name: "Resuming…" })
        .element(),
    ).toBeDisabled()
    expect(
      page
        .getByRole("button", { name: "Stopping…" })
        .element(),
    ).toBeDisabled()
  })
})

describe("a word cut by a twentieth of a pixel", () => {
  test.each([
    0, 90, 270,
  ])("counts as cut on a stage turned %i°, though the rounded widths match", (turn) => {
    const stage = document.createElement("div")
    stage.style.cssText = `position: absolute; top: 100px; left: 100px; transform: rotate(${turn}deg)`
    const word = document.createElement("span")
    word.style.cssText =
      "display: block; overflow: hidden; font: 600 13px sans-serif; white-space: nowrap; text-overflow: ellipsis"
    word.textContent = "Preparing"
    stage.append(word)
    document.body.append(stage)
    onTestFinished(() => stage.remove())
    word.style.width = "max-content"
    const fullWidth = Number.parseFloat(
      getComputedStyle(word).width,
    )
    // The reviewer's chip: 0.03 px short, and it read "Prepari…".
    word.style.width = `${fullWidth - 0.05}px`

    expect(word.scrollWidth).toBeLessThanOrEqual(
      word.clientWidth + 1,
    )
    expect(isTextCut(word)).toBe(true)

    // One 1/64 px layout unit over still draws whole, as "Failed" did.
    word.style.width = `${fullWidth - 1 / 64}px`

    expect(isTextCut(word)).toBe(false)

    word.style.width = `${fullWidth + 0.4}px`

    expect(isTextCut(word)).toBe(false)
  })
})

describe("a clock tick that widens the finish time", () => {
  test.each(
    FONTS,
  )("in %s, folds a row whose state word it would cut", async (font) => {
    useTestFont(font)
    const clock = {
      ms: new Date(2026, 0, 5, 7, 59, 30).getTime(),
    }
    const now = vi
      .spyOn(Date, "now")
      .mockImplementation(() => clock.ms)
    onTestFinished(() => {
      now.mockRestore()
      nowMs.value = Date.now()
    })
    nowMs.value = clock.ms
    const [, ...rest] = buildPrinters(5)
    const widths = Array.from(
      { length: 100 },
      (_, index) => 1101 + index * 2,
    )
    const [firstWidth = 0] = widths
    await mountOnPanel({
      width: firstWidth,
      height: 900,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          state: "preparing",
          percent: 0,
          currentLayer: 99998,
          totalLayers: 99999,
          remainingMinutes: 120,
          finishAtMs: undefined,
        }),
        ...rest,
      ],
    })
    const problems: string[] = []
    let ticksSeen = 0
    for (const width of widths) {
      clock.ms = new Date(2026, 0, 5, 7, 59, 30).getTime()
      nowMs.value = clock.ms
      await page.viewport(width, 900)
      await nextFrame()
      if (!areFactsDrawn()) {
        continue
      }
      // 9:59a becomes 10:00a, one character wider, with no new payload.
      clock.ms = new Date(2026, 0, 5, 8, 0, 30).getTime()
      nowMs.value = clock.ms
      await nextFrame()
      ticksSeen += 1
      problems.push(
        ...findCutWords(
          ".printer-card .printer-state-label",
        ).map((word) => `${width}x900: "${word}" is cut`),
      )
    }

    expect(ticksSeen).toBeGreaterThan(20)
    expect(problems).toEqual([])
  }, 90_000)
})

describe("a pending button in the 2×2 grid", () => {
  test.each(
    FONTS,
  )("in %s, keeps Resuming… inside its button", async (font) => {
    useTestFont(font)
    const problems = await sweepWidths({
      widths: [613, 664, 712, 912, 1195, 1196, 1292],
      height: 884,
      printers: buildPrinters(4),
      findProblems: () => [
        ...findCutWords(
          ".printer-card .printer-action-label",
        ).map((word) => `"${word}" is cut`),
        ...drawnWithin(
          document.body,
          ".printer-card .printer-action-label",
        )
          .filter((label) => {
            const button = label.closest("button")
            const box = label.getBoundingClientRect()
            return (
              button !== null &&
              Math.max(box.width, box.height) > 1 &&
              !isInside(
                textBox(label),
                button.getBoundingClientRect(),
              )
            )
          })
          .map(
            (label) =>
              `"${label.textContent}" leaves its button`,
          ),
        ...findLayoutProblems(),
      ],
    })

    expect(
      document.querySelector(
        '.printer-status[data-layout="quad"]',
      ),
    ).not.toBeNull()
    expect(problems).toEqual([])
    expect(
      page
        .getByRole("button", { name: "Resuming…" })
        .element(),
    ).toBeDisabled()
  })
})

describe("a live turn of the stage", () => {
  test.each(
    FONTS,
  )("in %s, the rows settle after the stage turns 90°", async (font) => {
    useTestFont(font)
    const [, ...rest] = buildPrinters(5)
    const { server } = await mountOnPanel({
      width: 1200,
      height: 1137,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          state: "preparing",
          percent: 0,
          currentLayer: 99998,
          totalLayers: 99999,
          // Just over a day away, so it reads with its weekday.
          finishAtMs: Date.now() + (24 * 60 + 5) * 60_000,
        }),
        ...rest,
      ],
    })
    server.push({
      type: "settings",
      settings: buildSettings({ orientation: 90 }),
    })
    await expect
      .poll(
        () =>
          document
            .querySelector<HTMLElement>(".stage")
            ?.style.transform.includes("90deg") ?? false,
      )
      .toBe(true)
    await nextFrame()
    await nextFrame()

    // Settled: no more measuring than a second's clock tick asks for.
    const measure = vi.spyOn(
      Range.prototype,
      "getBoundingClientRect",
    )
    onTestFinished(() => measure.mockRestore())
    await new Promise((resolve) => setTimeout(resolve, 500))

    expect(measure.mock.calls.length).toBeLessThan(40)
    expect(
      findCutWords(".printer-card .printer-state-label"),
    ).toEqual([])
    expect(findLayoutProblems()).toEqual([])
  })
})

describe("a clock that makes room again", () => {
  test.each(
    FONTS,
  )("in %s, the facts come back once the finish drops its weekday", async (font) => {
    useTestFont(font)
    const clock = {
      ms: new Date(2026, 0, 5, 22, 58, 30).getTime(),
    }
    const now = vi
      .spyOn(Date, "now")
      .mockImplementation(() => clock.ms)
    onTestFinished(() => {
      now.mockRestore()
      nowMs.value = Date.now()
    })
    nowMs.value = clock.ms
    const [, ...rest] = buildPrinters(5)
    const widths = Array.from(
      { length: 120 },
      (_, index) => 1101 + index * 2,
    )
    const [firstWidth = 0] = widths
    const printers = [
      buildPrinterJob({
        id: "printer-1",
        name: "Printer 1",
        state: "preparing",
        percent: 0,
        currentLayer: 99998,
        totalLayers: 99999,
        // 10:59 p.m. tomorrow: a weekday now, a bare time after midnight.
        finishAtMs: new Date(2026, 0, 6, 22, 59).getTime(),
      }),
      ...rest,
    ]
    const { server } = await mountOnPanel({
      width: firstWidth,
      height: 900,
      printers: [
        buildPrinterJob({
          id: "printer-1",
          name: "Printer 1",
          state: "preparing",
          percent: 0,
          currentLayer: 99998,
          totalLayers: 99999,
          // 10:59 p.m. tomorrow: a weekday now, a bare time after midnight.
          finishAtMs: new Date(
            2026,
            0,
            6,
            22,
            59,
          ).getTime(),
        }),
        ...rest,
      ],
    })
    const problems: string[] = []
    let foldsSeen = 0
    for (const width of widths) {
      clock.ms = new Date(2026, 0, 5, 22, 58, 30).getTime()
      nowMs.value = clock.ms
      await page.viewport(width, 900)
      await nextFrame()
      if (areFactsDrawn()) {
        continue
      }
      foldsSeen += 1
      // Past midnight the finish is today, and needs no weekday.
      clock.ms = new Date(2026, 0, 6, 0, 1, 30).getTime()
      nowMs.value = clock.ms
      await nextFrame()
      await nextFrame()
      const isDrawnAfterTick = areFactsDrawn()
      // The same payload again is a fresh look at the same words.
      server.push({
        type: "printers",
        data: { printers: structuredClone(printers) },
      })
      await nextFrame()
      await nextFrame()
      if (isDrawnAfterTick !== areFactsDrawn()) {
        problems.push(
          `${width}x900: the tick left the facts ${isDrawnAfterTick ? "drawn" : "folded"}, a fresh look ${isDrawnAfterTick ? "folds" : "draws"} them`,
        )
      }
    }

    expect(problems).toEqual([])
    // Only a wide font folds these rows at all.
    if (font === "a much wider font") {
      expect(foldsSeen).toBeGreaterThan(0)
    }
  }, 90_000)
})

describe("Layer and Finishes in a narrow 2×2 card", () => {
  test.each(
    FONTS,
  )("in %s, keep their whole values", async (font) => {
    useTestFont(font)
    const finish = new Date()
    finish.setMonth(finish.getMonth() + 1, 28)
    finish.setHours(22, 59, 0, 0)
    const [first, ...rest] = buildPrinters(4)
    const problems = await sweepWidths({
      widths: [
        613, 652, 664, 682, 712, 812, 1012, 1195, 1196,
        1292,
      ],
      height: 884,
      printers: [
        {
          ...first,
          state: "preparing" as const,
          percent: 0,
          currentLayer: 99998,
          totalLayers: 99999,
          finishAtMs: finish.getTime(),
        } as PrinterJob,
        ...rest,
      ],
      findProblems: () => [
        ...findCutWords(
          ".printer-card .printer-metric:not(.is-filament) dd span",
        ).map((word) => `"${word}" is cut`),
        ...findLayoutProblems(),
      ],
    })

    expect(
      document.querySelector(
        '.printer-status[data-layout="quad"]',
      ),
    ).not.toBeNull()
    expect(problems).toEqual([])
  })
})

describe("a backdrop tap through the WebKit touch adapter", () => {
  test("closes the hidden-printer list", async () => {
    await mountOnPanel({
      width: 480,
      height: 480,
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
    await settleDialogMotion()
    const point = { x: 20, y: 240 }
    expect(
      document.elementFromPoint(point.x, point.y),
    ).toHaveClass("filament-details-dialog")

    dragWithAdapter({ from: point, to: point })

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
  })
})

describe("a finger dragged from the backdrop into the list", () => {
  test("keeps the hidden-printer list open", async () => {
    await mountOnPanel({
      width: 480,
      height: 480,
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
    await settleDialogMotion()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    const overlay = box?.parentElement
    if (!box || !overlay) {
      throw new Error("The list did not open.")
    }
    const from = { x: 20, y: 240 }
    const to = { x: 240, y: 240 }
    expect(document.elementFromPoint(from.x, from.y)).toBe(
      overlay,
    )
    expect(
      box.contains(document.elementFromPoint(to.x, to.y)),
    ).toBe(true)

    dragWithAdapter({ from, to })

    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(overlay.dataset.closing).toBeUndefined()
    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
  })
})

describe("the hidden-printer list with no row drawn", () => {
  test("in a much wider font, keeps every entry through a minute tick and a fresh payload", async () => {
    useTestFont("a much wider font")
    const clock = {
      ms: new Date(2026, 0, 5, 7, 59, 30).getTime(),
    }
    const now = vi
      .spyOn(Date, "now")
      .mockImplementation(() => clock.ms)
    onTestFinished(() => {
      now.mockRestore()
      nowMs.value = Date.now()
    })
    nowMs.value = clock.ms
    const printers = buildPrinters(5).map((printer) => ({
      ...printer,
      state: "preparing" as const,
      percent: 0,
    }))
    const { server } = await mountOnPanel({
      width: 240,
      height: 824,
      printers,
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    // The case under test: the strip stands in for every row.
    expect(
      document.querySelectorAll(".printer-card"),
    ).toHaveLength(0)
    expect(strip).toHaveTextContent("5 printers")
    if (!strip) {
      throw new Error("Five printers drew no strip.")
    }
    await userEvent.click(strip)
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    await settleDialogMotion()
    const box = document.querySelector<HTMLElement>(
      '[role="dialog"]',
    )
    const countEntries = () =>
      box?.querySelectorAll(".printer-details-item").length
    expect(countEntries()).toBe(5)

    clock.ms = new Date(2026, 0, 5, 8, 0, 30).getTime()
    nowMs.value = clock.ms
    await nextFrame()
    await nextFrame()
    await nextFrame()

    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
    expect(countEntries()).toBe(5)

    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()
    await nextFrame()

    expect(document.querySelector('[role="dialog"]')).toBe(
      box,
    )
    expect(countEntries()).toBe(5)
  })
})

describe("the hidden-printer list's opener after a refresh", () => {
  test.each([
    "a minute tick",
    "the same payload again",
  ])("in a much wider font, Escape after %s returns focus to the strip", async (refresh) => {
    useTestFont("a much wider font")
    const clock = {
      ms: new Date(2026, 0, 5, 7, 59, 30).getTime(),
    }
    const now = vi
      .spyOn(Date, "now")
      .mockImplementation(() => clock.ms)
    onTestFinished(() => {
      now.mockRestore()
      nowMs.value = Date.now()
    })
    nowMs.value = clock.ms
    const printers = buildPrinters(5).map((printer) => ({
      ...printer,
      state: "preparing" as const,
      percent: 0,
    }))
    const { server } = await mountOnPanel({
      width: 240,
      height: 824,
      printers,
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    // The case under test: the strip stands in for every row.
    expect(
      document.querySelectorAll(".printer-card"),
    ).toHaveLength(0)
    expect(strip).toHaveTextContent("5 printers")
    strip?.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    await settleDialogMotion()

    if (refresh === "a minute tick") {
      clock.ms = new Date(2026, 0, 5, 8, 0, 30).getTime()
      nowMs.value = clock.ms
    } else {
      server.push({
        type: "printers",
        data: { printers: structuredClone(printers) },
      })
    }
    await nextFrame()
    await nextFrame()
    await nextFrame()
    expect(page.getByRole("dialog").element()).toBeVisible()
    await userEvent.keyboard("{Escape}")

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    await expect
      .poll(() => document.activeElement)
      .toBe(document.querySelector(".printer-overflow"))
  })
})

describe("a focused strip through a refresh", () => {
  const mountRowless = async ({
    isIdleFirst = false,
  }: {
    isIdleFirst?: boolean
  } = {}) => {
    useTestFont("a much wider font")
    const clock = {
      ms: new Date(2026, 0, 5, 7, 59, 30).getTime(),
    }
    const now = vi
      .spyOn(Date, "now")
      .mockImplementation(() => clock.ms)
    onTestFinished(() => {
      now.mockRestore()
      nowMs.value = Date.now()
    })
    nowMs.value = clock.ms
    const printers = buildPrinters(5).map((printer) => ({
      ...printer,
      state: "preparing" as const,
      percent: 0,
    }))
    const { server } = await mountOnPanel({
      width: 240,
      height: 824,
      printers: isIdleFirst ? [] : printers,
    })
    if (isIdleFirst) {
      server.push({
        type: "printers",
        data: { printers: structuredClone(printers) },
      })
      await nextFrame()
      await nextFrame()
    }
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    // The case under test: the strip stands in for every row.
    expect(
      document.querySelectorAll(".printer-card"),
    ).toHaveLength(0)
    expect(strip).toHaveTextContent("5 printers")
    const refresh = async (
      kind: "a minute tick" | "the same payload again",
    ) => {
      if (kind === "a minute tick") {
        clock.ms += 60_000
        nowMs.value = clock.ms
      } else {
        server.push({
          type: "printers",
          data: { printers: structuredClone(printers) },
        })
      }
      await nextFrame()
      await nextFrame()
      await nextFrame()
    }
    return { strip, refresh }
  }

  test.each([
    "a minute tick" as const,
    "the same payload again" as const,
  ])("in a much wider font, keeps focus after %s, and Enter opens the list", async (kind) => {
    const { strip, refresh } = await mountRowless()
    strip?.focus()
    await refresh(kind)

    expect(document.activeElement).toBe(
      document.querySelector(".printer-overflow"),
    )
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
  })

  test("in a much wider font, on a view that started with no printers, keeps focus after a minute tick", async () => {
    const { strip, refresh } = await mountRowless({
      isIdleFirst: true,
    })
    strip?.focus()
    await refresh("a minute tick")

    expect(document.activeElement).toBe(
      document.querySelector(".printer-overflow"),
    )
  })

  test("in a much wider font, keeps focus after a right-click on the strip and a minute tick", async () => {
    const { strip, refresh } = await mountRowless()
    if (!strip) {
      throw new Error("Five printers drew no strip.")
    }
    strip.focus()
    const rightButton = {
      bubbles: true,
      button: 2,
      pointerId: 1,
      pointerType: "mouse",
      ...findPointOn(strip),
    }
    strip.dispatchEvent(
      new PointerEvent("pointerdown", rightButton),
    )
    strip.dispatchEvent(
      new PointerEvent("pointerup", rightButton),
    )
    strip.dispatchEvent(
      new MouseEvent("contextmenu", rightButton),
    )
    await refresh("a minute tick")

    expect(document.activeElement).toBe(
      document.querySelector(".printer-overflow"),
    )
  })

  test("in a much wider font, keeps focus after a short finger drag on the strip and the same payload", async () => {
    const { strip, refresh } = await mountRowless()
    if (!strip) {
      throw new Error("Five printers drew no strip.")
    }
    strip.focus()
    const { clientX, clientY } = findPointOn(strip)
    dragWithAdapter({
      from: { x: clientX, y: clientY },
      to: { x: clientX + 20, y: clientY },
    })
    expect(document.activeElement).toBe(strip)
    await refresh("the same payload again")

    expect(document.activeElement).toBe(
      document.querySelector(".printer-overflow"),
    )
  })

  test("in a much wider font, a strip the user left does not take focus back", async () => {
    const { strip, refresh } = await mountRowless()
    strip?.focus()
    strip?.blur()
    await refresh("a minute tick")

    expect(document.activeElement).toBe(document.body)
  })
})

describe("a control that stays away through a quick run of updates", () => {
  test("does not take focus when it comes back", async () => {
    const printers = buildPrinters(5)
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers,
    })
    const jobSelector =
      '[data-focus-key="printer-job:printer-1"]'
    document
      .querySelector<HTMLElement>(jobSelector)
      ?.focus()
    expect(document.activeElement).toBe(
      document.querySelector(jobSelector),
    )
    // One update a frame, each without Printer 1.
    for (const _ of Array.from({ length: 5 })) {
      server.push({
        type: "printers",
        data: {
          printers: structuredClone(printers.slice(1)),
        },
      })
      await nextFrame()
      expect(document.querySelector(jobSelector)).toBeNull()
    }
    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelector(jobSelector),
    ).not.toBeNull()
    expect(document.activeElement).not.toBe(
      document.querySelector(jobSelector),
    )
  })
})

describe("a dialog opened by a tap through the WebKit touch adapter", () => {
  test.each([
    "Printer 1's job",
    "nothing",
  ])("returns focus to the strip when focus was on %s", async (start) => {
    await mountOnPanel({
      width: 480,
      height: 480,
      shape: "round",
      orientation: 90,
      printers: buildPrinters(11),
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    if (!strip) {
      throw new Error("Eleven printers drew no strip.")
    }
    if (start === "Printer 1's job") {
      document
        .querySelector<HTMLElement>(
          '[data-focus-key="printer-job:printer-1"]',
        )
        ?.focus()
      expect(document.activeElement).not.toBe(document.body)
    }
    const { clientX, clientY } = findPointOn(strip)
    const point = { x: clientX, y: clientY }
    dragWithAdapter({ from: point, to: point })
    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
    await settleDialogMotion()
    await userEvent.keyboard("{Escape}")

    await expect
      .poll(() => document.querySelector('[role="dialog"]'))
      .toBeNull()
    await expect
      .poll(() => document.activeElement)
      .toBe(document.querySelector(".printer-overflow"))
  })
})

describe("a control that comes back", () => {
  test.each([
    "after a click on another printer's name",
    "after it stays away",
  ])("does not take focus %s", async (absence) => {
    const printers = buildPrinters(5)
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers,
    })
    const jobSelector =
      '[data-focus-key="printer-job:printer-1"]'
    document
      .querySelector<HTMLElement>(jobSelector)
      ?.focus()
    expect(document.activeElement).toBe(
      document.querySelector(jobSelector),
    )
    server.push({
      type: "printers",
      data: {
        printers: structuredClone(printers.slice(1)),
      },
    })
    await nextFrame()
    await nextFrame()
    await nextFrame()
    if (
      absence === "after a click on another printer's name"
    ) {
      const name = document.querySelector(".printer-name")
      if (!name) {
        throw new Error("No printer name is drawn.")
      }
      await userEvent.click(name)
    }
    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelector(jobSelector),
    ).not.toBeNull()
    expect(document.activeElement).not.toBe(
      document.querySelector(jobSelector),
    )
  })
})

/**
 * A finger pressed through the WebKit touch adapter, held still, to be
 * lifted later: after a live update, say.
 */
const pressWithAdapter = (
  point: {
    x: number
    y: number
  },
  {
    finger = 0,
  }: {
    // Fingers after the first share the first one's adapter.
    finger?: number
  } = {},
) => {
  if (finger === 0) {
    onTestFinished(installTouchPointerFallback())
  }
  const target = document.elementFromPoint(point.x, point.y)
  if (!target) {
    throw new Error("Nothing lies under the finger.")
  }
  const pointer = {
    bubbles: true,
    pointerId: 2 + finger,
    pointerType: "touch",
    isPrimary: finger === 0,
    clientX: point.x,
    clientY: point.y,
  }
  const touchAt = (at: { x: number; y: number }) =>
    new Touch({
      identifier: 7 + finger,
      target,
      clientX: at.x,
      clientY: at.y,
    })
  const touch = touchAt(point)
  const position = { current: point }
  target.dispatchEvent(
    new PointerEvent("pointerdown", pointer),
  )
  target.dispatchEvent(
    new TouchEvent("touchstart", {
      bubbles: true,
      cancelable: true,
      changedTouches: [touch],
    }),
  )
  return {
    target,
    // A move, sent where WPE WebKit sends it: the element the touch began on.
    move: (to: { x: number; y: number }) => {
      position.current = to
      target.dispatchEvent(
        new TouchEvent("touchmove", {
          bubbles: true,
          cancelable: true,
          changedTouches: [touchAt(to)],
        }),
      )
    },
    cancel: () => {
      target.dispatchEvent(
        new TouchEvent("touchcancel", {
          bubbles: true,
          cancelable: true,
          changedTouches: [touch],
        }),
      )
    },
    /*
     * As WPE WebKit does, the end of a touch goes to the element it began
     * on, even once a live update has removed that element. Other engines
     * send it where the document hears it.
     */
    lift: ({
      to = "the element it began on",
    }: {
      to?: "the element it began on" | "the document"
    } = {}) => {
      document.body.dispatchEvent(
        new PointerEvent("pointerup", pointer),
      )
      ;(to === "the document"
        ? document
        : target
      ).dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          changedTouches: [touchAt(position.current)],
        }),
      )
    },
  }
}

describe("a tap on the strip through a live update", () => {
  test("in a much wider font, opens the list after the same payload redraws a rowless strip", async () => {
    useTestFont("a much wider font")
    const printers = buildPrinters(5).map((printer) => ({
      ...printer,
      state: "preparing" as const,
      percent: 0,
    }))
    const { server } = await mountOnPanel({
      width: 252,
      height: 836,
      printers,
    })
    const strip = document.querySelector<HTMLButtonElement>(
      ".printer-overflow",
    )
    // The case under test: the strip stands in for every row.
    expect(
      document.querySelectorAll(".printer-card"),
    ).toHaveLength(0)
    expect(strip).toHaveTextContent("5 printers")
    if (!strip) {
      throw new Error("Five printers drew no strip.")
    }
    const { clientX, clientY } = findPointOn(strip)
    const finger = pressWithAdapter({
      x: clientX,
      y: clientY,
    })
    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()
    await nextFrame()
    expect(strip.isConnected).toBe(false)
    expect(
      document.querySelector(".printer-overflow"),
    ).toHaveTextContent("5 printers")
    finger.lift()

    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
  })

  test("opens the list when the chip under the finger leaves", async () => {
    const printers = buildPrinters(12)
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers: printers.slice(0, 11),
    })
    const chip = document.querySelector(
      ".printer-overflow-item",
    )
    if (!chip) {
      throw new Error("Eleven printers drew no chip.")
    }
    expect(chip).toHaveTextContent("Printer 10")
    const { clientX, clientY } = findPointOn(chip)
    const finger = pressWithAdapter({
      x: clientX,
      y: clientY,
    })
    expect(chip.contains(finger.target)).toBe(true)
    server.push({
      type: "printers",
      data: {
        printers: structuredClone(
          printers.filter(({ id }) => id !== "printer-10"),
        ),
      },
    })
    await nextFrame()
    await nextFrame()
    expect(chip.isConnected).toBe(false)
    expect(
      document.querySelector(".printer-overflow"),
    ).toHaveTextContent("Printer 12")
    finger.lift()

    await expect
      .element(page.getByRole("dialog"))
      .toBeVisible()
  })
})

describe("two controls that leave one after the other", () => {
  test("the second does not take focus when both come back", async () => {
    const printers = buildPrinters(5)
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers,
    })
    const findJob = (number: number) =>
      document.querySelector<HTMLElement>(
        `[data-focus-key="printer-job:printer-${number}"]`,
      )
    const cards = document.querySelector(".printer-cards")
    if (!cards) {
      throw new Error("Five printers drew no cards.")
    }
    findJob(1)?.focus()
    /*
     * As soon as Printer 1 is gone, before its two frames end, Printer 2
     * takes focus and is sent away too. A mutation observer acts before
     * the next frame; a poll would wait past the first count.
     */
    await new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (findJob(1)) {
          return
        }
        const second = findJob(2)
        if (!second) {
          observer.disconnect()
          resolve()
          return
        }
        if (document.activeElement !== second) {
          second.focus()
          server.push({
            type: "printers",
            data: {
              printers: structuredClone(printers.slice(2)),
            },
          })
        }
      })
      observer.observe(cards, {
        childList: true,
        subtree: true,
      })
      server.push({
        type: "printers",
        data: {
          printers: structuredClone(printers.slice(1)),
        },
      })
    })
    expect(document.activeElement).toBe(document.body)
    for (const _ of Array.from({ length: 6 })) {
      await nextFrame()
    }
    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()

    expect(findJob(2)).not.toBeNull()
    expect(document.activeElement).toBe(document.body)
  })
})

describe("a held Pause through a live update", () => {
  const holdPause = async () => {
    const printers = buildPrinters(6).map((printer) => ({
      ...printer,
      state: "printing" as const,
    }))
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers,
    })
    const pause = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-pause:printer-1"]',
    )
    if (!pause) {
      throw new Error("Printer 1 drew no Pause.")
    }
    expect(pause).toHaveTextContent("Pause")
    const { clientX, clientY } = findPointOn(pause)
    const finger = pressWithAdapter({
      x: clientX,
      y: clientY,
    })
    const send = async (next: PrinterJob[]) => {
      server.push({
        type: "printers",
        data: { printers: structuredClone(next) },
      })
      await nextFrame()
      await nextFrame()
    }
    const asPaused = printers.map((printer, index) =>
      index === 0
        ? { ...printer, state: "paused" as const }
        : printer,
    )
    return { finger, pause, printers, asPaused, send }
  }

  test.each([
    "the element it began on" as const,
    "the document" as const,
  ])("opens no question when the printer leaves and comes back paused, with the release sent to %s", async (to) => {
    const { finger, pause, printers, asPaused, send } =
      await holdPause()
    await send(printers.slice(1))
    await send(asPaused)
    expect(pause.isConnected).toBe(false)
    expect(
      document.querySelector(
        '[data-focus-key="printer-pause:printer-1"]',
      ),
    ).toHaveTextContent("Resume")
    finger.lift({ to })
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelector('[role="dialog"]'),
    ).toBeNull()
  })

  test("opens no question when the printer pauses under the finger", async () => {
    const { finger, pause, asPaused, send } =
      await holdPause()
    await send(asPaused)
    expect(pause.isConnected).toBe(true)
    expect(pause).toHaveTextContent("Resume")
    finger.lift()
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelector('[role="dialog"]'),
    ).toBeNull()
  })

  test("still asks to pause after the same payload again", async () => {
    const { finger, printers, send } = await holdPause()
    await send(printers)
    finger.lift()

    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("Pause this print?")
  })
})

describe("two fingers on Stop and the strip", () => {
  test("the strip's release does not open its list over the Stop question", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(11),
    })
    const stop = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-stop:printer-1"]',
    )
    const strip = document.querySelector<HTMLElement>(
      ".printer-overflow",
    )
    if (!stop || !strip) {
      throw new Error(
        "Eleven printers drew no Stop or no strip.",
      )
    }
    const stopPoint = findPointOn(stop)
    const stripPoint = findPointOn(strip)
    const onStop = pressWithAdapter({
      x: stopPoint.clientX,
      y: stopPoint.clientY,
    })
    const onStrip = pressWithAdapter(
      { x: stripPoint.clientX, y: stripPoint.clientY },
      { finger: 1 },
    )
    onStop.lift()
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("Stop this print?")
    onStrip.lift()
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelectorAll('[aria-modal="true"]'),
    ).toHaveLength(1)
    expect(
      page.getByRole("dialog").element(),
    ).toHaveTextContent("Stop this print?")
  })
})

describe("the adapter's listeners on a pressed element", () => {
  test("in a much wider font, go once a touch on a strip that a refresh removed is cancelled", async () => {
    useTestFont("a much wider font")
    const printers = buildPrinters(5).map((printer) => ({
      ...printer,
      state: "preparing" as const,
      percent: 0,
    }))
    const { server } = await mountOnPanel({
      width: 252,
      height: 836,
      printers,
    })
    const strip = document.querySelector<HTMLElement>(
      ".printer-overflow",
    )
    expect(strip).toHaveTextContent("5 printers")
    if (!strip) {
      throw new Error("Five printers drew no strip.")
    }
    const { clientX, clientY } = findPointOn(strip)
    const target = document.elementFromPoint(
      clientX,
      clientY,
    )
    if (!target) {
      throw new Error("Nothing lies under the finger.")
    }
    const removed = vi.spyOn(target, "removeEventListener")
    const finger = pressWithAdapter({
      x: clientX,
      y: clientY,
    })
    server.push({
      type: "printers",
      data: { printers: structuredClone(printers) },
    })
    await nextFrame()
    await nextFrame()
    expect(target.isConnected).toBe(false)
    finger.cancel()

    expect(
      removed.mock.calls.map(([type]) => type).sort(),
    ).toEqual(["touchcancel", "touchend", "touchmove"])
  })
})

describe("the touch panel's navigation edges", () => {
  test.each([
    {
      name: "Printer 1's Stop, by the view drawer's right handle at 384x824",
      width: 384,
      height: 824,
      hasViewDrawer: true,
      selector: '[data-focus-key="printer-stop:printer-1"]',
      question: "Stop this print?",
    },
    {
      name: "the strip, by the bottom swipe edge at 1280x720",
      width: 1280,
      height: 720,
      hasViewDrawer: false,
      selector: ".printer-overflow",
      question: "2 more printers",
    },
  ])("leave every part of $name to the control", async ({
    width,
    height,
    hasViewDrawer,
    selector,
    question,
  }) => {
    await mountOnPanel({
      width,
      height,
      hasViewDrawer,
      printers: buildPrinters(11),
    })
    const control =
      document.querySelector<HTMLElement>(selector)
    if (!control) {
      throw new Error(
        `Eleven printers drew no ${selector}.`,
      )
    }
    const box = control.getBoundingClientRect()
    // A finger 4 px inside the control's outer side, or its foot.
    const point =
      selector === ".printer-overflow"
        ? {
            x: (box.left + box.right) / 2,
            y: box.bottom - 3,
          }
        : {
            x: box.right - 4,
            y: (box.top + box.bottom) / 2,
          }

    expect(findCoveredControls()).toEqual([])
    expect(
      control.contains(
        document.elementFromPoint(point.x, point.y),
      ),
    ).toBe(true)
    dragWithAdapter({ from: point, to: point })
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent(question)
  })
})

describe("a held view's hand-back edges", () => {
  test.each([
    {
      name: "Printer 1's Stop at 384x824",
      width: 384,
      height: 824,
      shape: "square",
      orientation: 0,
      selector: '[data-focus-key="printer-stop:printer-1"]',
      side: "right",
      question: "Stop this print?",
    },
    {
      name: "Printer 1's Stop at 384x824 turned 90°",
      width: 384,
      height: 824,
      shape: "square",
      orientation: 90,
      selector: '[data-focus-key="printer-stop:printer-1"]',
      side: "right",
      question: "Stop this print?",
    },
    {
      name: "the strip at 1280x720",
      width: 1280,
      height: 720,
      shape: "square",
      orientation: 0,
      selector: ".printer-overflow",
      side: "left",
      question: "more printers",
    },
    {
      name: "the strip on a 289 px round panel",
      width: 289,
      height: 289,
      shape: "round",
      orientation: 0,
      selector: ".printer-overflow",
      side: "left",
      question: "11 printers",
    },
  ] as const)("leave every part of $name to the control", async ({
    width,
    height,
    shape,
    orientation,
    selector,
    side,
    question,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      orientation,
      isViewHeld: true,
      printers: buildPrinters(11),
    })
    const control =
      document.querySelector<HTMLElement>(selector)
    if (!control) {
      throw new Error(
        `Eleven printers drew no ${selector}.`,
      )
    }
    expect(
      document.querySelector(".stage.has-hand-back-edge"),
    ).not.toBeNull()
    expect(findCoveredControls()).toEqual([])
    /*
     * A finger 4 px inside the control's outer side, along the stage's own
     * width: a turned stage's sides lie at the window's top and bottom.
     */
    const box = control.getBoundingClientRect()
    const isTurned = orientation === 90
    const point = isTurned
      ? {
          x: (box.left + box.right) / 2,
          y:
            side === "right" ? box.bottom - 4 : box.top + 4,
        }
      : {
          x:
            side === "right" ? box.right - 4 : box.left + 4,
          y: (box.top + box.bottom) / 2,
        }
    expect(
      control.contains(
        document.elementFromPoint(point.x, point.y),
      ),
    ).toBe(true)
    dragWithAdapter({ from: point, to: point })
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent(question)
  })

  test.each(
    (
      [
        { width: 1280, height: 720, shape: "square" },
        { width: 720, height: 720, shape: "square" },
        { width: 480, height: 320, shape: "square" },
        { width: 384, height: 824, shape: "square" },
        { width: 289, height: 289, shape: "round" },
        { width: 480, height: 480, shape: "round" },
      ] as const
    ).flatMap((panel) =>
      COUNTS.map((count) => ({ ...panel, count })),
    ),
  )("cover no control at $width x $height ($shape) with $count printers", async ({
    width,
    height,
    shape,
    count,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      isViewHeld: true,
      printers: buildPrinters(count),
    })
    expect(findCoveredControls()).toEqual([])
  })
})

describe("the Views drawer over a question", () => {
  test("keeps every key from the Stop it covers", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11),
    })
    const stop = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-stop:printer-1"]',
    )
    if (!stop) {
      throw new Error("Eleven printers drew no Stop.")
    }
    await userEvent.click(stop)
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("Stop this print?")
    const question = document.querySelector<HTMLElement>(
      '[aria-modal="true"]',
    )
    const edge = document.querySelector<HTMLElement>(
      '[data-castkit-target="navigation-edge:right"]',
    )
    if (!question || !edge) {
      throw new Error("No question or no drawer edge.")
    }
    const questionFocus =
      document.activeElement as HTMLElement | null
    edge.click()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    const drawer = document.querySelector(".view-drawer")
    expect(drawer?.contains(document.activeElement)).toBe(
      true,
    )

    for (let press = 0; press < 8; press += 1) {
      await userEvent.tab()
      expect(
        question.contains(document.activeElement),
      ).toBe(false)
    }
    await userEvent.keyboard("{Enter}")
    expect(
      server.commands.filter(
        (command) => command.action === "printer_stop",
      ),
    ).toEqual([])

    // Escape closes the drawer, not the question, and focus goes back.
    if (document.querySelector(".view-drawer")) {
      await userEvent.keyboard("{Escape}")
    }
    expect(
      document.querySelector(".view-drawer"),
    ).toBeNull()
    expect(question.isConnected).toBe(true)
    expect(document.activeElement).toBe(questionFocus)
  })

  test("gives focus back to the question when a mouse opened the drawer", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11).map((printer) => ({
        ...printer,
        state: "printing" as const,
      })),
    })
    const stop = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-stop:printer-1"]',
    )
    const edge = document.querySelector<HTMLElement>(
      ".view-edge-handle.is-right",
    )
    if (!stop || !edge) {
      throw new Error("No Stop or no drawer handle.")
    }
    await userEvent.click(stop)
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("Stop this print?")
    // A mouse click focuses the handle it lands on.
    await userEvent.click(edge)
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    await userEvent.keyboard("{Escape}")
    expect(
      document.querySelector(".view-drawer"),
    ).toBeNull()

    const question = document.querySelector(
      ".printer-confirm",
    )
    expect(question?.contains(document.activeElement)).toBe(
      true,
    )
    await userEvent.keyboard("{Enter}")
    expect(
      document.querySelector(".view-drawer"),
    ).toBeNull()
    expect(
      server.commands.filter(
        (command) => command.action === "printer_stop",
      ),
    ).toEqual([])
  })

  test.each(
    ([240, 289, 320, 480] as const).flatMap((size) =>
      ([0, 90] as const).flatMap((orientation) =>
        (["left", "right"] as const).flatMap((edge) =>
          [false, true].map((isViewHeld) => ({
            size,
            orientation,
            edge,
            isViewHeld,
          })),
        ),
      ),
    ),
  )("on a $size px round panel ($orientation°), the $edge drawer, held $isViewHeld, stops Tab and Shift+Tab on the glass", async ({
    size,
    orientation,
    edge,
    isViewHeld,
  }) => {
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      orientation,
      isViewHeld,
      hasViewDrawer: true,
      extraViews: [
        {
          name: "Workshopcameraandprintfarmoverview".repeat(
            3,
          ),
          clientId: "long-name",
        },
        ...Array.from({ length: 9 }, (_, index) => ({
          name: `Workshop Printer Camera ${index + 1}`,
          clientId: `workshop-${index + 1}`,
        })),
      ],
      printers: buildPrinters(11),
    })
    document
      .querySelector<HTMLElement>(
        `.view-edge-handle.is-${edge}`,
      )
      ?.click()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    const options = document.querySelectorAll(
      ".view-drawer-option",
    )
    const offGlass: string[] = []
    const drawer = document.querySelector(".view-drawer")
    if (!(drawer instanceof HTMLElement)) {
      throw new Error("No drawer.")
    }
    const drawerStyle = getComputedStyle(drawer)
    const band =
      drawer.clientHeight -
      Number.parseFloat(drawerStyle.paddingTop) -
      Number.parseFloat(drawerStyle.paddingBottom)
    // Measured in the stage's own frame, so a turned stage counts the same.
    const findStageOffset = (element: HTMLElement) => {
      let left = 0
      let top = 0
      for (
        let node: Element | null = element;
        node instanceof HTMLElement &&
        !node.classList.contains("stage");
        node = node.offsetParent
      ) {
        left += node.offsetLeft
        top += node.offsetTop
      }
      return { left, top: top - drawer.scrollTop }
    }
    const stageRadius = size / 2
    const checkFocused = async (direction: string) => {
      await nextFrame()
      const focused = document.activeElement
      if (
        !(focused instanceof HTMLElement) ||
        !focused.classList.contains("view-drawer-option")
      ) {
        return
      }
      const { left, top } = findStageOffset(focused)
      const right = left + focused.offsetWidth
      const bottom = top + focused.offsetHeight
      // An option taller than the padded band shows its start instead.
      const isTall = focused.offsetHeight > band
      const corners = [
        [left, top],
        [right, top],
        ...(isTall
          ? []
          : [
              [left, bottom],
              [right, bottom],
            ]),
      ]
      const isOnGlass = corners.every(
        ([pointX = 0, pointY = 0]) =>
          Math.hypot(
            pointX - stageRadius,
            pointY - stageRadius,
          ) <=
          stageRadius + 1,
      )
      if (!isOnGlass) {
        offGlass.push(
          `${direction} ${(focused.textContent ?? "").slice(0, 20)}`,
        )
      }
    }
    for (
      let press = 0;
      press < options.length;
      press += 1
    ) {
      await userEvent.tab()
      await checkFocused("Tab")
    }
    for (
      let press = 0;
      press < options.length;
      press += 1
    ) {
      await userEvent.tab({ shift: true })
      await checkFocused("Shift+Tab")
    }
    expect(offGlass).toEqual([])
    // Every name is drawn whole: nothing cuts off what tells two apart.
    expect(
      Array.from(options).filter((option) =>
        [option, ...option.querySelectorAll("*")].some(
          (part) =>
            part.scrollHeight > part.clientHeight + 1,
        ),
      ),
    ).toEqual([])
  })

  test("a mouse press on a tall option, scrolled part way, selects it", async () => {
    const { cdp } = await import("vitest/browser")
    const { server } = await mountOnPanel({
      width: 240,
      height: 240,
      shape: "round",
      isViewHeld: true,
      hasViewDrawer: true,
      extraViews: [
        {
          name: "Workshopcameraandprintfarmoverview".repeat(
            3,
          ),
          clientId: "long-name",
        },
        { name: "Calendar", clientId: "calendar" },
      ],
      printers: buildPrinters(11),
    })
    document
      .querySelector<HTMLElement>(
        ".view-edge-handle.is-right",
      )
      ?.click()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    const drawer =
      document.querySelector<HTMLElement>(".view-drawer")
    const option = document.querySelector<HTMLElement>(
      '[data-castkit-target="view-drawer:select:long-name"]',
    )
    if (!drawer || !option) {
      throw new Error("No drawer or no long option.")
    }
    // The option's top lies above the drawer's top, its rest in view.
    drawer.scrollTop = option.offsetTop + 40
    await nextFrame()
    const optionBox = option.getBoundingClientRect()
    const drawerBox = drawer.getBoundingClientRect()
    const pointX = (optionBox.left + optionBox.right) / 2
    // Near the drawer's top: the part a scroll to the option's start moves.
    const pointY =
      Math.max(optionBox.top, drawerBox.top) + 12
    expect(
      option.contains(
        document.elementFromPoint(pointX, pointY),
      ),
    ).toBe(true)
    for (const type of [
      "mousePressed",
      "mouseReleased",
    ] as const) {
      await cdp().send("Input.dispatchMouseEvent", {
        type,
        x: pointX,
        y: pointY,
        button: "left",
        clickCount: 1,
      })
    }

    await expect
      .poll(() =>
        server.commands.filter(
          (command) => command.action === "view",
        ),
      )
      .toEqual([{ action: "view", value: "long-name" }])
  })
})

describe("a dialog on a touch panel's navigation edges", () => {
  test.each(
    (
      [
        { width: 320, height: 824, shape: "square" },
        { width: 384, height: 824, shape: "square" },
        { width: 480, height: 320, shape: "square" },
        { width: 1280, height: 720, shape: "square" },
        { width: 289, height: 289, shape: "round" },
        { width: 480, height: 480, shape: "round" },
      ] as const
    ).flatMap((panel) =>
      (
        [
          {
            dialog: "the Stop question",
            opener:
              '[data-focus-key="printer-stop:printer-1"]',
          },
          {
            dialog: "the hidden-printer list",
            opener: ".printer-overflow",
          },
          {
            dialog: "the filament list",
            opener:
              '[data-focus-key^="printer-filaments:"]',
          },
        ] as const
      ).flatMap((dialog) =>
        [false, true].flatMap((isViewHeld) =>
          FONTS.map((font) => ({
            ...panel,
            ...dialog,
            isViewHeld,
            font,
          })),
        ),
      ),
    ),
  )("in $font, $dialog leaves every control to itself at $width x $height ($shape), held $isViewHeld", async ({
    width,
    height,
    shape,
    opener,
    isViewHeld,
    font,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width,
      height,
      shape,
      isViewHeld,
      hasViewDrawer: true,
      leftSwipeViewId: "clock",
      // Printing, so Stop asks with its widest words, "Keep printing".
      printers: buildPrinters(11).map((printer) => ({
        ...printer,
        state: "printing" as const,
      })),
    })
    const control = drawnWithin(document.body, opener)[0]
    if (!(control instanceof HTMLElement)) {
      // This panel draws no such control; another case covers the dialog.
      return
    }
    control.click()
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .not.toBeNull()
    await nextFrame()

    expect(
      findCoveredControls(
        '[aria-modal="true"] button, [aria-modal="true"] a',
      ),
    ).toEqual([])
    /*
     * The shell's edges stay above the dialog, so a tap there still works.
     * Where two edges overlap, as the hand-back edge over the drawer's
     * handle, the shell decides which takes the tap.
     */
    const EDGE_SELECTOR =
      ".view-edge-handle, .view-swipe-edge, .hand-back-edge"
    expect(
      drawnWithin(document.body, EDGE_SELECTOR).flatMap(
        (edge) => {
          const box = edge.getBoundingClientRect()
          const centerX = (box.left + box.right) / 2
          const centerY = (box.top + box.bottom) / 2
          const hit = document.elementFromPoint(
            centerX,
            centerY,
          )
          return hit?.closest(EDGE_SELECTOR)
            ? []
            : [
                `a tap at ${Math.round(centerX)}, ${Math.round(centerY)} on ${edge.className} lands on ${hit?.className}`,
              ]
        },
      ),
    ).toEqual([])
  })
  // Fewer printers fill a round stage, so their question pads for itself.
  test.each(
    (
      [
        { width: 320, height: 824, shape: "square" },
        { width: 1280, height: 720, shape: "square" },
        { width: 240, height: 240, shape: "round" },
        { width: 320, height: 320, shape: "round" },
        { width: 360, height: 360, shape: "round" },
        { width: 480, height: 480, shape: "round" },
      ] as const
    ).flatMap((panel) =>
      [1, 3].flatMap((count) =>
        [false, true].flatMap((isViewHeld) =>
          FONTS.map((font) => ({
            ...panel,
            count,
            isViewHeld,
            font,
          })),
        ),
      ),
    ),
  )("in $font, the Stop question for $count printers leaves every control to itself at $width x $height ($shape), held $isViewHeld", async ({
    width,
    height,
    shape,
    count,
    isViewHeld,
    font,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width,
      height,
      shape,
      isViewHeld,
      hasViewDrawer: true,
      leftSwipeViewId: "clock",
      printers: buildPrinters(count).map((printer) => ({
        ...printer,
        state: "printing" as const,
      })),
    })
    const stop = drawnWithin(
      document.body,
      '[data-focus-key="printer-stop:printer-1"]',
    )[0]
    if (!(stop instanceof HTMLElement)) {
      throw new Error("Printer 1 drew no Stop.")
    }
    stop.click()
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .not.toBeNull()
    await nextFrame()

    expect(
      findCoveredControls(
        '[aria-modal="true"] button, [aria-modal="true"] a',
      ),
    ).toEqual([])
  })
  // A small round panel, held, leaves the lists little room between its edges.
  test.each(
    (
      [
        {
          dialog: "the filament list",
          count: 1,
          opener: '[data-focus-key^="printer-filaments:"]',
        },
        {
          dialog: "the hidden-printer list",
          count: 11,
          opener: ".printer-overflow",
        },
      ] as const
    ).flatMap((dialog) =>
      ([240, 289, 320] as const).flatMap((size) =>
        ([0, 90] as const).flatMap((orientation) =>
          [false, true].flatMap((isViewHeld) =>
            FONTS.map((font) => ({
              ...dialog,
              size,
              orientation,
              isViewHeld,
              font,
            })),
          ),
        ),
      ),
    ),
  )("in $font, $dialog fits a $size px round panel ($orientation°), held $isViewHeld", async ({
    count,
    opener,
    size,
    orientation,
    isViewHeld,
    font,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width: size,
      height: size,
      shape: "round",
      orientation,
      isViewHeld,
      hasViewDrawer: true,
      // A long job name, as a subtitle and in each row, wraps to many lines.
      printers: buildPrinters(count).map((printer) => ({
        ...printer,
        state: "printing" as const,
        jobName:
          "Modular Workbench Storage Drawer Bracket - Left and Right Supports - PETG Black",
      })),
    })
    const control = drawnWithin(document.body, opener)[0]
    if (!(control instanceof HTMLElement)) {
      throw new Error(`No ${opener} on this panel.`)
    }
    control.click()
    await expect
      .poll(() =>
        document.querySelector(".filament-details-box"),
      )
      .not.toBeNull()
    await nextFrame()
    const box = document.querySelector<HTMLElement>(
      ".filament-details-box",
    )
    if (!box) {
      throw new Error("No list.")
    }

    expect(
      findCoveredControls(".filament-details-box button"),
    ).toEqual([])
    // Nothing in the head spills past the box, and the title keeps its words.
    const head = box.querySelector<HTMLElement>(
      ".filament-details-head",
    )
    const title = box.querySelector<HTMLElement>(
      ".filament-details-head h2",
    )
    if (!head || !title) {
      throw new Error("No head or no title.")
    }
    expect(head.scrollWidth).toBeLessThanOrEqual(
      head.clientWidth,
    )
    expect(box.scrollWidth).toBeLessThanOrEqual(
      box.clientWidth,
    )
    expect(title.clientWidth).toBeGreaterThanOrEqual(60)
    // Focus on Close as the list opens leaves the heading in sight.
    expect(box.contains(document.activeElement)).toBe(true)
    expect(box.scrollTop).toBe(0)
    // No word in the heading or a row's name is split across two lines.
    expect(
      findSplitWords(head).concat(
        Array.from(
          box.querySelectorAll(".filament-details-list li"),
        ).flatMap((row) =>
          Array.from(
            row.querySelectorAll(".filament-details-name"),
          ).flatMap((name) =>
            findSplitWords(name, findContentWidth(row)),
          ),
        ),
      ),
    ).toEqual([])
  })

  // Words that fit the head or the row whole, but not beside Close or a badge.
  test.each(
    (
      [
        {
          dialog: "one printer's details",
          count: 5,
          opener:
            '[data-focus-key="printer-job:printer-1"]',
          // The details' title is the printer's name.
          jobName: "WorkbenchBracket",
          name: "WorkbenchBracket",
        },
        {
          dialog: "the filament list",
          count: 1,
          opener: '[data-focus-key^="printer-filaments:"]',
          jobName: "WorkbenchEnclosureForVoron",
          name: undefined,
        },
        {
          dialog: "the hidden-printer list",
          count: 11,
          opener: ".printer-overflow",
          jobName: undefined,
          name: "Workbench",
        },
      ] as const
    ).flatMap((dialog) =>
      (
        [
          {
            width: 390,
            height: 824,
            shape: "square",
            orientation: 0,
          },
          {
            width: 400,
            height: 824,
            shape: "square",
            orientation: 0,
          },
          {
            width: 824,
            height: 460,
            shape: "square",
            orientation: 90,
          },
          {
            width: 289,
            height: 289,
            shape: "round",
            orientation: 90,
          },
        ] as const
      ).flatMap((panel) =>
        [false, true].flatMap((isViewHeld) =>
          FONTS.map((font) => ({
            ...dialog,
            ...panel,
            isViewHeld,
            font,
          })),
        ),
      ),
    ),
  )("in $font, $dialog splits no word that fits whole at $width x $height ($shape, $orientation°), held $isViewHeld", async ({
    count,
    opener,
    jobName,
    name,
    width,
    height,
    shape,
    orientation,
    isViewHeld,
    font,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width,
      height,
      shape,
      orientation,
      isViewHeld,
      hasViewDrawer: true,
      printers: buildPrinters(count).map((printer) => ({
        ...printer,
        state: "printing" as const,
        ...(jobName ? { jobName } : {}),
        ...(name ? { name } : {}),
      })),
    })
    const control = drawnWithin(document.body, opener)[0]
    if (!(control instanceof HTMLElement)) {
      // This panel draws no such control; another case covers the dialog.
      return
    }
    control.click()
    await expect
      .poll(() =>
        document.querySelector(".filament-details-head"),
      )
      .not.toBeNull()
    await nextFrame()
    const box = document.querySelector<HTMLElement>(
      ".filament-details-box",
    )
    const head = document.querySelector<HTMLElement>(
      ".filament-details-head",
    )
    if (!box || !head) {
      throw new Error("No list.")
    }

    expect(
      findSplitWords(head).concat(
        Array.from(
          box.querySelectorAll(".filament-details-list li"),
        ).flatMap((row) =>
          Array.from(
            row.querySelectorAll(".filament-details-info"),
          ).flatMap((info) =>
            findSplitWords(info, findContentWidth(row)),
          ),
        ),
      ),
    ).toEqual([])
    expect(box.scrollWidth).toBeLessThanOrEqual(
      box.clientWidth,
    )
  })

  // Panels on both sides of the 260 px narrow list, held and not.
  test.each(
    (
      [
        { width: 300, height: 824, shape: "square" },
        { width: 325, height: 824, shape: "square" },
        { width: 340, height: 824, shape: "square" },
        { width: 384, height: 824, shape: "square" },
        { width: 360, height: 360, shape: "round" },
        { width: 369, height: 369, shape: "round" },
        { width: 400, height: 400, shape: "round" },
      ] as const
    ).flatMap((panel) =>
      [false, true].flatMap((isViewHeld) =>
        FONTS.map((font) => ({
          ...panel,
          isViewHeld,
          font,
        })),
      ),
    ),
  )("in $font, the filament list's heading keeps its words whole at $width x $height ($shape), held $isViewHeld", async ({
    width,
    height,
    shape,
    isViewHeld,
    font,
  }) => {
    useTestFont(font)
    await mountOnPanel({
      width,
      height,
      shape,
      isViewHeld,
      hasViewDrawer: true,
      printers: buildPrinters(1).map((printer) => ({
        ...printer,
        state: "printing" as const,
        jobName:
          "Modular Workbench Storage Drawer Bracket - Left and Right Supports - PETG Black",
      })),
    })
    const opener = document.querySelector<HTMLElement>(
      '[data-focus-key^="printer-filaments:"]',
    )
    if (!opener) {
      throw new Error(
        "One printer drew no filament control.",
      )
    }
    opener.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .poll(() =>
        document.querySelector(".filament-details-head"),
      )
      .not.toBeNull()
    await nextFrame()
    const box = document.querySelector<HTMLElement>(
      ".filament-details-box",
    )
    const head = document.querySelector<HTMLElement>(
      ".filament-details-head",
    )
    if (!box || !head) {
      throw new Error("No list.")
    }

    expect(findSplitWords(head)).toEqual([])
    expect(box.scrollTop).toBe(0)
    expect(document.activeElement).toBe(
      head.querySelector(".filament-details-close"),
    )
    expect(
      findCoveredControls(".filament-details-box button"),
    ).toEqual([])
  })
})

describe("the Views drawer and live updates", () => {
  // The 384x824 test panel's snapshot again, as a profile update sends it.
  const buildPanelSnapshot = ({
    hasViewDrawer,
    views = [
      {
        name: "Printer Status",
        clientId: "printer-status",
      },
      { name: "Clock", clientId: "clock" },
    ],
  }: {
    hasViewDrawer: boolean
    views?: { name: string; clientId: string }[]
  }) =>
    buildSnapshot({
      view: "printer-status",
      device: buildDeviceProfile({
        width: 384,
        height: 824,
        hasTouch: true,
        hasViewDrawer,
        repaint: "instant",
        views,
      }),
      settings: buildSettings(),
      data: { printers: { printers: buildPrinters(11) } },
    })

  const openDrawerFromRightEdge = async () => {
    const edge = document.querySelector<HTMLElement>(
      '[data-castkit-target="navigation-edge:right"]',
    )
    if (!edge) {
      throw new Error("No right drawer edge.")
    }
    edge.click()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
  }

  // Everything on the stage that the drawer is drawn over.
  const findCoveredStageParts = () => {
    const switcher = document.querySelector(
      ".view-switcher",
    )
    const stage = document.querySelector(".stage")
    if (!switcher || !stage) {
      throw new Error("No stage or no view switcher.")
    }
    return Array.from(stage.children).filter(
      (child) =>
        child.compareDocumentPosition(switcher) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    )
  }

  test("a view a live update puts behind the open drawer gets no key", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11),
    })
    await openDrawerFromRightEdge()
    server.push({ type: "view", view: "clock" })
    await expect
      .poll(() =>
        document
          .querySelector(".stage")
          ?.getAttribute("data-view"),
      )
      .toBe("clock")

    expect(
      findCoveredStageParts().every(
        (part) => part instanceof HTMLElement && part.inert,
      ),
    ).toBe(true)
    const switcher = document.querySelector(
      ".view-switcher",
    )
    for (let press = 0; press < 6; press += 1) {
      await userEvent.tab()
      expect(
        document.activeElement === document.body ||
          switcher?.contains(document.activeElement),
      ).toBe(true)
    }
  })

  test("a profile that takes the drawer away leaves nothing inert, and it stays closed", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11),
    })
    await openDrawerFromRightEdge()
    server.push(
      buildPanelSnapshot({ hasViewDrawer: false }),
    )
    await expect
      .poll(() => document.querySelector(".view-switcher"))
      .toBeNull()

    expect(
      Array.from(
        document.querySelectorAll<HTMLElement>(".stage *"),
      ).filter((element) => element.inert),
    ).toEqual([])
    server.push(buildPanelSnapshot({ hasViewDrawer: true }))
    await expect
      .poll(() =>
        document.querySelector(".view-edge-handle"),
      )
      .not.toBeNull()
    expect(
      document.querySelector(".view-drawer"),
    ).toBeNull()
  })

  test.each([
    "Escape",
    "Close",
    "the Clock option",
  ] as const)("closing with %s gives focus back to the drawer's handle, not the swipe edge beside it", async (closer) => {
    await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      leftSwipeViewId: "clock",
      printers: buildPrinters(11),
    })
    document
      .querySelector<HTMLElement>(
        ".view-edge-handle.is-right",
      )
      ?.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    if (closer === "Escape") {
      await userEvent.keyboard("{Escape}")
    } else {
      document
        .querySelector<HTMLElement>(
          closer === "Close"
            ? ".view-drawer-close"
            : '[data-castkit-target="view-drawer:select:clock"]',
        )
        ?.click()
    }

    await expect
      .poll(() => document.activeElement?.className)
      .toBe("view-edge-handle is-right")
  })

  test("a drawer a tap opened, with nothing focused, gives focus to its handle on Escape", async () => {
    await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      leftSwipeViewId: "clock",
      printers: buildPrinters(11),
    })
    const handle = document.querySelector<HTMLElement>(
      ".view-edge-handle.is-right",
    )
    if (!handle) {
      throw new Error("No right drawer handle.")
    }
    const box = handle.getBoundingClientRect()
    const point = {
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
    }
    expect(document.activeElement).toBe(document.body)
    dragWithAdapter({ from: point, to: point })
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    await userEvent.keyboard("{Escape}")

    await expect
      .poll(() => document.activeElement?.className)
      .toBe("view-edge-handle is-right")
  })

  test("a live update that removes the focused option keeps focus in the drawer", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      extraViews: [
        { name: "Now Playing", clientId: "now-playing" },
      ],
      printers: buildPrinters(11),
    })
    await openDrawerFromRightEdge()
    document
      .querySelector<HTMLElement>(
        '[data-castkit-target="view-drawer:select:now-playing"]',
      )
      ?.focus()
    server.push(
      buildPanelSnapshot({
        hasViewDrawer: true,
        views: [
          {
            name: "Printer Status",
            clientId: "printer-status",
          },
          { name: "Clock", clientId: "clock" },
        ],
      }),
    )
    await expect
      .poll(() =>
        document.querySelector(
          '[data-castkit-target="view-drawer:select:now-playing"]',
        ),
      )
      .toBeNull()

    expect(
      document
        .querySelector(".view-drawer")
        ?.contains(document.activeElement),
    ).toBe(true)
  })

  test("a swipe a finger began before the drawer opened asks for no view", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      extraViews: [
        { name: "Now Playing", clientId: "now-playing" },
      ],
      printers: buildPrinters(11),
    })
    const swipe = pressWithAdapter({ x: 192, y: 10 })
    expect(
      swipe.target.getAttribute("data-castkit-target"),
    ).toBe("navigation-edge:top")
    const opener = pressWithAdapter(
      { x: 376, y: 400 },
      { finger: 1 },
    )
    opener.lift()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    swipe.move({ x: 192, y: 100 })
    swipe.lift()
    await nextFrame()

    expect(
      server.commands.filter(
        (command) => command.action === "view",
      ),
    ).toEqual([])
  })

  test("a pull on drawer handles that went away does not open the drawer they come back to", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11),
    })
    const pull = pressWithAdapter({ x: 376, y: 400 })
    expect(
      pull.target.getAttribute("data-castkit-target"),
    ).toBe("navigation-edge:right")
    server.push(
      buildPanelSnapshot({ hasViewDrawer: false }),
    )
    await expect
      .poll(() => document.querySelector(".view-switcher"))
      .toBeNull()
    server.push(buildPanelSnapshot({ hasViewDrawer: true }))
    await expect
      .poll(() =>
        document.querySelector(".view-edge-handle"),
      )
      .not.toBeNull()
    pull.move({ x: 300, y: 400 })
    await nextFrame()

    expect(
      document.querySelector(".view-drawer"),
    ).toBeNull()
  })

  test("a lift from hand-back edges that went away leaves a new press to end the new hold", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      isViewHeld: true,
      printers: buildPrinters(11),
    })
    const oldFinger = pressWithAdapter({ x: 376, y: 400 })
    for (const isViewHeld of [false, true]) {
      server.push({
        type: "settings",
        settings: buildSettings({ isViewHeld }),
      })
      await expect
        .poll(
          () =>
            document.querySelector(".hand-back-edge") !==
            null,
        )
        .toBe(isViewHeld)
    }
    const newFinger = pressWithAdapter(
      { x: 376, y: 400 },
      { finger: 1 },
    )
    oldFinger.lift()
    newFinger.lift()
    await nextFrame()

    expect(
      server.commands.filter(
        (command) => command.action === "view_release",
      ),
    ).toHaveLength(1)
  })

  test("a hold that begins under the open drawer leaves Close and the options to it", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildPrinters(11),
    })
    await openDrawerFromRightEdge()
    server.push({
      type: "settings",
      settings: buildSettings({ isViewHeld: true }),
    })
    await expect
      .poll(() => document.querySelector(".hand-back-edge"))
      .not.toBeNull()

    expect(
      findCoveredControls(".view-drawer button"),
    ).toEqual([])
    const close = document.querySelector<HTMLElement>(
      ".view-drawer-close",
    )
    if (!close) {
      throw new Error("The drawer drew no Close.")
    }
    const box = close.getBoundingClientRect()
    const point = {
      x: box.right - 4,
      y: (box.top + box.bottom) / 2,
    }
    dragWithAdapter({ from: point, to: point })
    await expect
      .poll(() => document.querySelector(".view-drawer"))
      .toBeNull()
    expect(
      server.commands.filter(
        (command) => command.action === "view_release",
      ),
    ).toEqual([])
  })

  test("closing the filament list gives focus to its card when the view folded its opener away", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(5).map((printer) => ({
        ...printer,
        state: "printing" as const,
      })),
    })
    const filament = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-filaments:printer-1"]',
    )
    if (!filament) {
      throw new Error("Printer 1 drew no filament control.")
    }
    filament.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .not.toBeNull()
    await page.viewport(384, 720)
    await expect
      .poll(() => filament.checkVisibility())
      .toBe(false)
    await userEvent.keyboard("{Escape}")
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .toBeNull()

    await expect
      .poll(
        () =>
          document.activeElement !== document.body &&
          filament
            .closest(".printer-card")
            ?.contains(document.activeElement),
      )
      .toBe(true)
  })

  test("closing gives focus to the handle when the control that had it folded away", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      hasViewDrawer: true,
      printers: buildPrinters(5).map((printer) => ({
        ...printer,
        state: "printing" as const,
      })),
    })
    const filament = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-filaments:printer-1"]',
    )
    if (!filament) {
      throw new Error("Printer 1 drew no filament control.")
    }
    filament.focus()
    expect(document.activeElement).toBe(filament)
    await openDrawerFromRightEdge()
    await page.viewport(384, 720)
    await expect
      .poll(() => filament.checkVisibility())
      .toBe(false)
    await userEvent.keyboard("{Escape}")

    await expect
      .poll(() => document.activeElement?.className)
      .toBe("view-edge-handle is-right")
  })

  test.each(
    (
      [
        {
          width: 240,
          height: 240,
          shape: "round",
          orientation: 0,
        },
        {
          width: 320,
          height: 320,
          shape: "round",
          orientation: 0,
        },
        {
          width: 320,
          height: 320,
          shape: "round",
          orientation: 90,
        },
        {
          width: 480,
          height: 480,
          shape: "round",
          orientation: 0,
        },
        {
          width: 480,
          height: 320,
          shape: "square",
          orientation: 0,
        },
        {
          width: 480,
          height: 320,
          shape: "square",
          orientation: 90,
        },
        {
          width: 480,
          height: 320,
          shape: "square",
          orientation: 270,
        },
        {
          width: 320,
          height: 824,
          shape: "square",
          orientation: 0,
        },
        {
          width: 384,
          height: 824,
          shape: "square",
          orientation: 0,
        },
        {
          width: 1280,
          height: 720,
          shape: "square",
          orientation: 0,
        },
      ] as const
    ).flatMap((panel) =>
      (["left", "right"] as const).flatMap((edge) =>
        [false, true].map((isViewHeld) => ({
          ...panel,
          edge,
          isViewHeld,
        })),
      ),
    ),
  )("the $edge drawer at $width x $height ($shape, $orientation°), held $isViewHeld, fits and leaves every button to itself", async ({
    width,
    height,
    shape,
    orientation,
    edge,
    isViewHeld,
  }) => {
    await mountOnPanel({
      width,
      height,
      shape,
      orientation,
      isViewHeld,
      hasViewDrawer: true,
      extraViews: [
        { name: "Now Playing", clientId: "now-playing" },
        { name: "Queue", clientId: "queue" },
        { name: "Calendar", clientId: "calendar" },
        { name: "Print Queue", clientId: "print-queue" },
        { name: "Ambient", clientId: "ambient" },
        // A long name with no spaces must wrap, not widen the drawer.
        {
          name: "Workshopcameraandprintfarmoverview",
          clientId: "long-name",
        },
      ],
      printers: buildPrinters(11),
    })
    document
      .querySelector<HTMLElement>(
        `.view-edge-handle.is-${edge}`,
      )
      ?.click()
    await expect
      .element(page.getByRole("dialog", { name: "Views" }))
      .toBeVisible()
    await nextFrame()
    const drawer = document.querySelector(".view-drawer")
    if (!drawer) {
      throw new Error("No drawer.")
    }

    expect(drawer.scrollWidth).toBeLessThanOrEqual(
      drawer.clientWidth,
    )
    // The buttons in view; a drag scrolls the rest into it.
    // Measured in the drawer's own frame, so a turned stage counts the same.
    const findTopInDrawer = (element: HTMLElement) => {
      let top = 0
      for (
        let node: Element | null = element;
        node instanceof HTMLElement && node !== drawer;
        node = node.offsetParent
      ) {
        top += node.offsetTop
      }
      return top - drawer.scrollTop
    }
    const shown = Array.from(
      drawer.querySelectorAll<HTMLElement>("button"),
    ).filter((button) => {
      const top = findTopInDrawer(button)
      return (
        top >= -0.5 &&
        top + button.offsetHeight <=
          drawer.clientHeight + 0.5
      )
    })
    expect(shown.length).toBeGreaterThan(0)

    // A narrow drawer's smaller sizes win over the drawer's own.
    const drawerStyle = getComputedStyle(drawer)
    const contentWidth =
      drawer.clientWidth -
      Number.parseFloat(drawerStyle.paddingLeft) -
      Number.parseFloat(drawerStyle.paddingRight)
    const close = drawer.querySelector(".view-drawer-close")
    if (!close) {
      throw new Error("The drawer drew no Close.")
    }
    expect(getComputedStyle(close).width).toBe(
      contentWidth <= 240 ? "48px" : "64px",
    )

    // On round glass, Close and the middle of each option lie on the circle.
    if (shape === "round") {
      const stageBox = document
        .querySelector(".stage")
        ?.getBoundingClientRect()
      if (!stageBox) {
        throw new Error("No stage.")
      }
      const centerX = (stageBox.left + stageBox.right) / 2
      const centerY = (stageBox.top + stageBox.bottom) / 2
      const radius = stageBox.width / 2
      const isOnGlass = (pointX: number, pointY: number) =>
        Math.hypot(pointX - centerX, pointY - centerY) <=
        radius + 1
      const closeBox = close.getBoundingClientRect()
      expect(
        [
          [closeBox.left, closeBox.top],
          [closeBox.right, closeBox.top],
          [closeBox.left, closeBox.bottom],
          [closeBox.right, closeBox.bottom],
        ].every(([pointX = 0, pointY = 0]) =>
          isOnGlass(pointX, pointY),
        ),
      ).toBe(true)
      expect(
        shown
          .filter((button) => button !== close)
          .map((button) => {
            const box = button.getBoundingClientRect()
            return isOnGlass(
              (box.left + box.right) / 2,
              (box.top + box.bottom) / 2,
            )
              ? ""
              : button.textContent
          })
          .filter(Boolean),
      ).toEqual([])
    }

    expect(
      findCoveredControls(".view-drawer button").filter(
        (problem) =>
          shown.some((button) =>
            problem.includes(` on ${button.className} `),
          ),
      ),
    ).toEqual([])
  })

  test("a finger drag scrolls a long drawer through the WebKit touch adapter", async () => {
    await mountOnPanel({
      width: 320,
      height: 320,
      shape: "round",
      isViewHeld: true,
      hasViewDrawer: true,
      extraViews: [
        { name: "Now Playing", clientId: "now-playing" },
        { name: "Queue", clientId: "queue" },
        { name: "Calendar", clientId: "calendar" },
        { name: "Print Queue", clientId: "print-queue" },
        { name: "Ambient", clientId: "ambient" },
      ],
      printers: buildPrinters(11),
    })
    await openDrawerFromRightEdge()
    const drawer =
      document.querySelector<HTMLElement>(".view-drawer")
    if (!drawer) {
      throw new Error("No drawer.")
    }
    expect(drawer.scrollHeight).toBeGreaterThan(
      drawer.clientHeight,
    )
    const finger = pressWithAdapter({ x: 180, y: 260 })
    for (const fingerY of [240, 200, 160, 120]) {
      finger.move({ x: 180, y: fingerY })
    }
    finger.lift()
    await nextFrame()

    expect(drawer.scrollTop).toBeGreaterThan(0)
    expect(
      document.querySelector(".view-drawer"),
    ).not.toBeNull()
  })

  test("a press on hand-back edges that went away cannot end the next hold", async () => {
    const { server } = await mountOnPanel({
      width: 384,
      height: 824,
      isViewHeld: true,
      printers: buildPrinters(11),
    })
    const finger = pressWithAdapter({ x: 376, y: 400 })
    expect(
      finger.target.getAttribute("data-castkit-target"),
    ).toBe("navigation-edge:hand-back-right")
    for (const isViewHeld of [false, true]) {
      server.push({
        type: "settings",
        settings: buildSettings({ isViewHeld }),
      })
      await expect
        .poll(
          () =>
            document.querySelector(".hand-back-edge") !==
            null,
        )
        .toBe(isViewHeld)
    }
    finger.lift()
    await nextFrame()

    expect(
      server.commands.filter(
        (command) => command.action === "view_release",
      ),
    ).toEqual([])
  })
})

describe("focus after a dialog closes without its opener", () => {
  const buildRunningPrinters = (count: number) =>
    buildPrinters(count).map((printer) => ({
      ...printer,
      state: "printing" as const,
    }))

  const askToStop = async (printerId: string) => {
    const stop = document.querySelector<HTMLElement>(
      `[data-focus-key="printer-stop:${printerId}"]`,
    )
    if (!stop) {
      throw new Error(`${printerId} drew no Stop.`)
    }
    stop.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("Stop this print?")
  }

  const findFocusedControl = () =>
    document.activeElement === document.body
      ? null
      : document.activeElement

  test("a question that expires leaves focus in the Views drawer", async () => {
    await mountOnPanel({
      width: 384,
      height: 824,
      hasViewDrawer: true,
      printers: buildRunningPrinters(11),
    })
    // Only the question's own timer is faked, so its 12 seconds can pass.
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const stop = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-stop:printer-1"]',
    )
    if (!stop) {
      throw new Error("Printer 1 drew no Stop.")
    }
    stop.click()
    await nextFrame()
    expect(
      document.querySelector('[aria-modal="true"]'),
    ).not.toBeNull()
    document
      .querySelector<HTMLElement>(
        '[data-castkit-target="navigation-edge:right"]',
      )
      ?.click()
    await nextFrame()
    const clock = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".view-drawer-option",
      ),
    ).find((option) => option.textContent === "Clock")
    if (!clock) {
      throw new Error("The drawer offers no Clock.")
    }
    clock.focus()
    expect(document.activeElement).toBe(clock)

    vi.advanceTimersByTime(12_100)
    await nextFrame()
    await nextFrame()

    expect(
      document.querySelector(".printer-confirm"),
    ).toBeNull()
    expect(document.activeElement).toBe(clock)
  })

  test("Escape gives focus to the strip when the asking row moved into it", async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildRunningPrinters(10),
    })
    await askToStop("printer-9")
    await page.viewport(1280, 320)
    await expect
      .poll(() =>
        document.querySelector(
          '[data-focus-key="printer-stop:printer-9"]',
        ),
      )
      .toBeNull()
    await userEvent.keyboard("{Escape}")

    await expect
      .poll(() => findFocusedControl())
      .toBe(
        document.querySelector(
          '[data-focus-key="printer-overflow"]',
        ),
      )
  })

  test("a printer that leaves while it asks gives focus to a control in the view", async () => {
    const { server } = await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildRunningPrinters(10),
    })
    await askToStop("printer-9")
    server.push({
      type: "printers",
      data: {
        printers: buildRunningPrinters(10).filter(
          (printer) => printer.id !== "printer-9",
        ),
      },
    })
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .toBeNull()

    await expect
      .poll(
        () =>
          document
            .querySelector(".printer-status")
            ?.contains(findFocusedControl()) ?? false,
      )
      .toBe(true)
  })

  test("the hidden printers' list that closes as the panel grows gives focus to a control in the view", async () => {
    await mountOnPanel({
      width: 1280,
      height: 320,
      printers: buildRunningPrinters(10),
    })
    const strip = document.querySelector<HTMLElement>(
      '[data-focus-key="printer-overflow"]',
    )
    if (!strip) {
      throw new Error(
        "Ten printers at 1280 x 320 drew no strip.",
      )
    }
    strip.focus()
    await userEvent.keyboard("{Enter}")
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .not.toBeNull()
    await page.viewport(1280, 1080)
    await expect
      .poll(() =>
        document.querySelector('[aria-modal="true"]'),
      )
      .toBeNull()

    await expect
      .poll(
        () =>
          document
            .querySelector(".printer-status")
            ?.contains(findFocusedControl()) ?? false,
      )
      .toBe(true)
  })
})

describe("one touch event that ends two contacts", () => {
  const mountWithStopAndStrip = async () => {
    await mountOnPanel({
      width: 1280,
      height: 720,
      printers: buildPrinters(11),
    })
    const stop = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="printer-stop:printer-1"]',
    )
    const strip = document.querySelector<HTMLElement>(
      ".printer-overflow",
    )
    if (!stop || !strip) {
      throw new Error(
        "Eleven printers drew no Stop or no strip.",
      )
    }
    onTestFinished(installTouchPointerFallback())
    return { stop, strip }
  }

  // One finger on each control, held.
  const pressEach = (controls: HTMLElement[]) =>
    controls.map((control, index) => {
      const { clientX, clientY } = findPointOn(control)
      const target = document.elementFromPoint(
        clientX,
        clientY,
      )
      if (!target) {
        throw new Error("Nothing lies under a finger.")
      }
      const pointer = {
        bubbles: true,
        pointerId: 2 + index,
        pointerType: "touch",
        isPrimary: index === 0,
        clientX,
        clientY,
      }
      const touch = new Touch({
        identifier: 7 + index,
        target,
        clientX,
        clientY,
      })
      target.dispatchEvent(
        new PointerEvent("pointerdown", pointer),
      )
      target.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          changedTouches: [touch],
        }),
      )
      return touch
    })

  const liftTogether = async (touches: Touch[]) => {
    document.dispatchEvent(
      new TouchEvent("touchend", {
        bubbles: true,
        cancelable: true,
        changedTouches: touches,
      }),
    )
    await nextFrame()
    await nextFrame()
  }

  test("opens one dialog, not two", async () => {
    const { stop, strip } = await mountWithStopAndStrip()
    await liftTogether(pressEach([stop, strip]))

    expect(
      document.querySelectorAll('[aria-modal="true"]'),
    ).toHaveLength(1)
  })

  test("leaves its click to the next contact when the first lifts from a disabled control", async () => {
    const { stop, strip } = await mountWithStopAndStrip()
    const touches = pressEach([stop, strip])
    // As a pending action disables its control under a held finger.
    stop.disabled = true
    await liftTogether(touches)

    await expect
      .element(page.getByRole("dialog"))
      .toHaveTextContent("more printers")
    expect(
      document.querySelectorAll('[aria-modal="true"]'),
    ).toHaveLength(1)
  })
})
