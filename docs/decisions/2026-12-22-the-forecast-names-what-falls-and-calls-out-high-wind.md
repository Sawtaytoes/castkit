# The forecast names what falls and calls out high wind

- **Status:** Accepted
- **Date:** 2026-12-22
- **Type:** Product behavior / View layout
- **Supersedes:** None
- **Superseded by:** None

## Decision

The large Clock (Agenda) forecast (panels of at least 640x400) shows two
hazards when they apply, and nothing when they do not.

- **What falls.** Each plotted hour has a kind: rain, snow, sleet, hail, or
  storms. The kind comes from the hour's condition when it names one. A wet
  hour whose condition is silent (Pirate Weather often says "windy" or
  "cloudy") falls back to the temperature: freezing or below is snow, above is
  rain. Without a temperature unit, the kind stays unknown and the panel says
  "Precip".
  - The chance labels over the bars carry the kind's weather mark.
  - Snow bars are open (outlined) beside filled rain bars, so a changeover
    shows in the bars.
  - Under the range bar, one line names the kind, or the first and last kinds
    of a changeover ("Rain to snow"), the highest chance, and the hour it
    peaks: "Rain 100% · 5a".
- **High wind.** An hour whose sustained wind or gust reaches 40 mph (in any
  unit Home Assistant reports, converted) is high wind. A second line names the
  strongest one, in the entity's own unit: "Gusts 45 mph · 3p". Without a wind
  unit the panel shows no wind, because it cannot tell a gale from a breeze.
- The column draws only the lines that finish inside it. Precipitation comes
  first, so with an agenda below the forecast, the wind line is the one
  dropped.

Home Assistant's weather payload carries `temperature_unit` and
`wind_speed_unit` beside the raw hourly rows, and CastKit reads each hour's
`wind_speed` and `wind_gust_speed`. Deciding what the numbers mean stays on
the server (`packages/server/src/views/forecastHazards.ts`); the view
receives finished words.

## Context

The Clock (Agenda) forecast drew a temperature line and the chance of
precipitation as bars. It did not say whether that chance was rain or snow, and
it had no wind at all. Home Assistant's hourly rows from Pirate Weather
already carry `condition`, `wind_speed`, and `wind_gust_speed`, so the data
was there; CastKit dropped it. The rows' numbers have no units of their own,
so the payload also needs the weather entity's temperature and wind units.

## Why

The owner asked for the forecast to show high wind and the chance of rain,
snow, sleet, and similar weather where it applies. The graph already drew the
chance of precipitation as bars, but not what would fall, and it did not show
wind at all. 40 mph is the owner's number, and it is also the National
Weather Service's sustained-wind floor for a High Wind Warning.

## Evidence

- Owner, chat, 2026-12-22: "Also, the weather graph or something should show
  if we have high winds (40mph) or something somewhere and % chance of rain or
  snow or sleet (or any other stuff like that) where applicable."
- Story: `Views/Clock (Agenda)` "Four-gray (800x480) — rain to snow with high
  wind".
- Tests: `packages/server/src/views/forecastHazards.test.ts`,
  `packages/views/src/clockAgendaForecast.test.ts`, and
  `packages/shared/src/viewData/parsers.test.ts`.
