/** @jsxRuntime automatic @jsxImportSource react */
import { WEATHER_MARK_SHAPES } from "@castkit/shared/viewData/weatherMarks"

/** One weather mark as a line drawing, in the color and weight a view asks for. */
export const WeatherMark = ({
  condition,
  size,
  color,
  strokeWidth,
  marginRight,
}: {
  condition: keyof typeof WEATHER_MARK_SHAPES
  size: number
  color: string
  strokeWidth: number
  marginRight?: number
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{
      flexShrink: 0,
      ...(marginRight === undefined ? {} : { marginRight }),
    }}
    aria-hidden="true"
  >
    {WEATHER_MARK_SHAPES[condition].map((shape) => (
      <path
        key={shape.pathData}
        d={shape.pathData}
        transform={shape.transform}
        strokeWidth={shape.strokeWidth}
      />
    ))}
  </svg>
)
