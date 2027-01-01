import { render, waitFor } from "@testing-library/preact"
import { expect, test } from "vitest"
import { AiUsageView } from "./AiUsageView.tsx"
import "../styles.css"
import "./platform.css"

const HOUR_MILLISECONDS = 3_600_000
/** A reset on a Wednesday at 10:34, which is among the widest reset texts. */
const resetsAtMs = new Date(2026, 0, 7, 10, 34).getTime()
const now = resetsAtMs - 100 * HOUR_MILLISECONDS

/** Draws one account per spending text in a panel of a real, fixed size. */
const renderUsage = async ({
  height,
  usedTexts,
  width,
}: {
  height: number
  usedTexts: string[]
  width: number
}) => {
  const { container } = render(
    <main class="platform">
      <div
        class="platform-panel"
        style={{
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        <AiUsageView
          data={{
            providers: usedTexts.map((usedText, index) => ({
              id: `account-${index}`,
              name: `Account ${index}`,
              isOk: true,
              windows: [
                {
                  id: "weekly",
                  label: "Weekly",
                  periodHours: 168,
                  percentUsed: 93,
                  resetsAtMs,
                  usedText,
                },
              ],
            })),
          }}
          now={now}
          settings={{ isAdaptiveLayout: true }}
        />
      </div>
    </main>,
  )
  await document.fonts.ready
  await waitFor(() =>
    expect(
      container.querySelectorAll(".ai-usage-window-foot"),
    ).toHaveLength(usedTexts.length),
  )
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      ".ai-usage-window-foot",
    ),
    (foot) => {
      const used = foot.querySelector<HTMLElement>(
        ".ai-usage-window-used",
      )
      const reset = foot.querySelector<HTMLElement>(
        ".ai-usage-window-reset",
      )
      if (!used || !reset) {
        throw new Error("Missing a spending or reset text")
      }
      return {
        isResetInside:
          reset.scrollWidth <= reset.clientWidth &&
          reset.getBoundingClientRect().right <=
            foot.getBoundingClientRect().right + 0.5,
        isUsedWhole: used.scrollWidth <= used.clientWidth,
      }
    },
  )
}

const sizes = [
  { width: 280, height: 700 },
  { width: 340, height: 460 },
  { width: 480, height: 320 },
  { width: 620, height: 300 },
  { width: 900, height: 700 },
]

test.each(
  sizes.flatMap((size) =>
    [
      ["$18.60 / $20"],
      ["$118.60 / $200", "12 credits"],
      ["0 available", "$18.60 / $20", "0 credits"],
    ].map((usedTexts) => ({ ...size, usedTexts })),
  ),
)("spending $usedTexts and its reset time fit whole at $width × $height", async (panel) => {
  const rows = await renderUsage(panel)
  rows.forEach((row) => {
    expect(row).toEqual({
      isResetInside: true,
      isUsedWhole: true,
    })
  })
})

test.each(
  sizes,
)("the reset time is whole beside a very long spending text at $width × $height", async (size) => {
  const rows = await renderUsage({
    ...size,
    usedTexts: [
      "Unlimited credits · Overage limit reached",
    ],
  })
  expect(rows[0]?.isResetInside).toBe(true)
})
