import type { WeatherConditionCode } from "./types.ts"

/** One SVG path element in a 24x24 Lucide weather condition mark. */
export type WeatherMarkShape = {
  /** SVG path `d` attribute in a 24x24 viewBox. */
  pathData: string
  transform?: string
  strokeWidth?: number
}

/** Lucide open-bottom cloud path used by precipitation marks. */
const LUCIDE_OPEN_CLOUD =
  "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"

/**
 * Lucide stroked SVG geometry (ISC) in a 24x24 box for every Home Assistant
 * weather condition code. Shared by browser views and server-rendered views so
 * condition marks stay consistent with the Lucide icon set without emoji or
 * symbol fonts.
 */
export const WEATHER_MARK_SHAPES: Record<
  WeatherConditionCode,
  readonly WeatherMarkShape[]
> = {
  sunny: [
    { pathData: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
    { pathData: "M12 2v2" },
    { pathData: "M12 20v2" },
    { pathData: "m4.93 4.93 1.41 1.41" },
    { pathData: "m17.66 17.66 1.41 1.41" },
    { pathData: "M2 12h2" },
    { pathData: "M20 12h2" },
    { pathData: "m6.34 17.66-1.41 1.41" },
    { pathData: "m19.07 4.93-1.41 1.41" },
  ],
  "clear-night": [
    {
      pathData:
        "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401",
    },
  ],
  cloudy: [
    {
      pathData:
        "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z",
    },
  ],
  partlycloudy: [
    { pathData: "M12 2v2" },
    { pathData: "m4.93 4.93 1.41 1.41" },
    { pathData: "M20 12h2" },
    { pathData: "m19.07 4.93-1.41 1.41" },
    { pathData: "M15.947 12.65a4 4 0 0 0-5.925-4.128" },
    {
      pathData:
        "M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z",
    },
  ],
  fog: [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "M16 17H7" },
    { pathData: "M17 21H9" },
  ],
  rainy: [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "M16 14v6" },
    { pathData: "M8 14v6" },
    { pathData: "M12 16v6" },
  ],
  pouring: [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "m9.2 22 3-7" },
    { pathData: "m9 13-3 7" },
    { pathData: "m17 13-3 7" },
  ],
  snowy: [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "M8 15h.01" },
    { pathData: "M8 19h.01" },
    { pathData: "M12 17h.01" },
    { pathData: "M12 21h.01" },
    { pathData: "M16 15h.01" },
    { pathData: "M16 19h.01" },
  ],
  "snowy-rainy": [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "M8 14v6" },
    { pathData: "M12 17h.01" },
    { pathData: "M12 21h.01" },
    { pathData: "M16 15h.01" },
    { pathData: "M16 19h.01" },
  ],
  hail: [
    { pathData: LUCIDE_OPEN_CLOUD },
    { pathData: "M16 14v2" },
    { pathData: "M8 14v2" },
    { pathData: "M16 20h.01" },
    { pathData: "M8 20h.01" },
    { pathData: "M12 16v2" },
    { pathData: "M12 22h.01" },
  ],
  lightning: [
    {
      pathData:
        "M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973",
    },
    { pathData: "m13 12-3 5h4l-3 5" },
  ],
  "lightning-rainy": [
    {
      pathData:
        "M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973",
    },
    { pathData: "m13 12-3 5h4l-3 5" },
    { pathData: "M7 15v5" },
    { pathData: "M18 16v5" },
  ],
  windy: [
    { pathData: "M12.8 19.6A2 2 0 1 0 14 16H2" },
    { pathData: "M17.5 8a2.5 2.5 0 1 1 2 4H2" },
    { pathData: "M9.8 4.4A2 2 0 1 1 11 8H2" },
  ],
  "windy-variant": [
    { pathData: "M12.8 19.6A2 2 0 1 0 14 16H2" },
    { pathData: "M17.5 8a2.5 2.5 0 1 1 2 4H2" },
    { pathData: "M9.8 4.4A2 2 0 1 1 11 8H2" },
  ],
  exceptional: [
    {
      pathData:
        "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
    },
    { pathData: "M12 9v4" },
    { pathData: "M12 17h.01" },
  ],
}
