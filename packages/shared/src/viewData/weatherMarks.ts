import type { WeatherConditionCode } from "./types.ts"

/** One SVG path element in a 24x24 weather condition mark. */
export type WeatherMarkShape = {
  /** SVG path `d` attribute in a 24x24 viewBox. */
  pathData: string
  transform?: string
  strokeWidth?: number
}

const CLOUD =
  "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"

/** The rain/snow cloud: open at the bottom, so the weather can fall out of it. */
const OPEN_CLOUD =
  "M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"

/**
 * Feather-style stroked SVG geometry (MIT) in a 24x24 box for every Home
 * Assistant weather condition code. Shared by browser views and server-rendered
 * views so condition marks stay consistent without emoji or symbol fonts.
 */
export const WEATHER_MARK_SHAPES: Record<
  WeatherConditionCode,
  readonly WeatherMarkShape[]
> = {
  sunny: [
    { pathData: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z" },
    {
      pathData:
        "M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42",
    },
  ],
  "clear-night": [
    {
      pathData:
        "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z",
    },
  ],
  cloudy: [{ pathData: CLOUD }],
  partlycloudy: [
    {
      pathData:
        "M11.2 8a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0z",
    },
    {
      pathData:
        "M8 1.5v1.6M1.5 8h1.6M3.4 3.4l1.1 1.1M12.6 3.4l-1.1 1.1M3.4 12.6l1.1-1.1",
    },
    {
      pathData:
        "M19.5 13.5h-.9A5.6 5.6 0 0 0 8 15.6 3.2 3.2 0 0 0 9.5 21.5h10a4 4 0 0 0 0-8z",
    },
  ],
  fog: [
    {
      pathData: CLOUD,
      transform: "translate(1.8 0) scale(0.85)",
    },
    { pathData: "M5 19.5h14M7 22.5h10" },
  ],
  rainy: [
    { pathData: OPEN_CLOUD },
    { pathData: "M16 13v8M8 13v8M12 15v8" },
  ],
  pouring: [
    { pathData: OPEN_CLOUD },
    {
      pathData:
        "M6 13l-1 8M10 13l-1 8M14 13l-1 8M18 13l-1 8",
    },
  ],
  snowy: [
    { pathData: OPEN_CLOUD },
    {
      pathData:
        "M8 16h.01M8 20h.01M12 18h.01M12 22h.01M16 16h.01M16 20h.01",
      strokeWidth: 3,
    },
  ],
  "snowy-rainy": [
    { pathData: OPEN_CLOUD },
    { pathData: "M8 13v8" },
    {
      pathData: "M12 17h.01M12 21h.01M16 15h.01M16 19h.01",
      strokeWidth: 3,
    },
  ],
  hail: [
    { pathData: OPEN_CLOUD },
    {
      pathData:
        "M9.4 18a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0zM13.4 21a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0zM17.4 18a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0z",
    },
  ],
  lightning: [
    {
      pathData:
        "M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9",
    },
    { pathData: "M13 11l-4 6h6l-4 6" },
  ],
  "lightning-rainy": [
    {
      pathData:
        "M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9",
    },
    { pathData: "M13 11l-4 6h6l-4 6M5.5 15v5M19 16v5" },
  ],
  windy: [
    {
      pathData:
        "M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2",
    },
  ],
  "windy-variant": [
    {
      pathData: CLOUD,
      transform: "translate(3 0) scale(0.75)",
    },
    {
      pathData:
        "M3 17.5h11a2 2 0 1 1-2 2M3 21.5h7a1.6 1.6 0 1 0-1.6-1.6",
    },
  ],
  exceptional: [
    {
      pathData:
        "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
    },
    { pathData: "M12 9v4M12 17h.01", strokeWidth: 2.6 },
  ],
}
