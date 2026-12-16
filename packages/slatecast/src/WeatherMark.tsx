import type { WeatherConditionCode } from "@castkit/shared/viewData/types"
import { WEATHER_MARK_SHAPES } from "@castkit/shared/viewData/weatherMarks"

/**
 * One drawn mark per Home Assistant weather condition code.
 *
 * Home Assistant sends only the code (`sunny`, `lightning-rainy`, …) and
 * CastKit already turns that into the words a panel prints; this renders the
 * shared geometry in weather colors so the same condition keeps its mark
 * across views.
 */
export const WeatherMark = ({
  condition,
  class: className = "weather-mark",
}: {
  condition: WeatherConditionCode
  class?: string
}) => (
  <svg
    class={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke={
      [
        "sunny",
        "partlycloudy",
        "lightning",
        "lightning-rainy",
      ].includes(condition)
        ? "#e8b339"
        : [
              "rainy",
              "pouring",
              "snowy",
              "snowy-rainy",
              "hail",
            ].includes(condition)
          ? "#69b9e8"
          : condition === "clear-night"
            ? "#ad9fe5"
            : condition === "exceptional"
              ? "#ed7e79"
              : "#9eafc4"
    }
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    data-condition={condition}
  >
    {WEATHER_MARK_SHAPES[condition].map((shape) => (
      <path
        key={shape.pathData}
        d={shape.pathData}
        transform={shape.transform}
        stroke-width={shape.strokeWidth}
      />
    ))}
  </svg>
)
