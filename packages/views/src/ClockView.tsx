/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import { getToneRoles } from "./toneRoles.ts"
import type { PanelViewProps } from "./viewProps.ts"
import {
  buildPanelRootStyle,
  getAccentColor,
} from "./viewStyles.ts"

/**
 * A big-clock view: centered time with the date beneath. Time/date are passed in
 * as pre-formatted strings (the server formats them in the configured timezone),
 * so the view stays a pure function of its props and renders identically under
 * both engines. Inline styles + flexbox (Satori-safe).
 */
export type ClockViewProps = PanelViewProps & {
  time: string
  date: string
}

export const ClockView = ({
  width,
  height,
  colorMode,
  time,
  date,
}: ClockViewProps) => {
  const accentColor = getAccentColor({
    colorMode,
    intent: "accent",
  })
  const tones = getToneRoles({ colorMode })

  const rootStyle: CSSProperties = {
    ...buildPanelRootStyle({
      width,
      height,
      colorMode,
    }),
    alignItems: "center",
    justifyContent: "center",
  }

  const timeStyle: CSSProperties = {
    display: "flex",
    fontSize: Math.round(height * 0.42),
    fontWeight: 700,
    lineHeight: 1,
    color: accentColor,
  }

  const dateStyle: CSSProperties = {
    display: "flex",
    fontSize: Math.round(height * 0.13),
    // Regular weight dithers too thin to read at a glance on ePaper panels
    // (maintainer feedback from the real glass, 2026-07-02).
    fontWeight: 700,
    marginTop: Math.round(height * 0.06),
    color: tones.secondaryText,
  }

  return (
    <div style={rootStyle}>
      <div style={timeStyle}>{time}</div>
      <div style={dateStyle}>{date}</div>
    </div>
  )
}
