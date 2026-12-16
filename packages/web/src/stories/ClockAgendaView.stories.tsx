import {
  type ClockAgendaForecast,
  ClockAgendaView,
} from "@castkit/views/ClockAgendaView"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { PanelFrame } from "../PanelFrame.tsx"
import {
  DEFAULT_PANEL_ARGS,
  PANEL_ARG_TYPES,
  type PanelStoryArgs,
  renderPanelStory,
} from "../storybook/panelArgs.tsx"

const FORECAST_FIXTURE: ClockAgendaForecast = {
  currentTemperature: 30,
  condition: "partlycloudy",
  highTemperature: 42,
  lowTemperature: 29,
  highText: "42°",
  lowText: "29°",
  hours: [
    {
      hourText: "8a",
      temperature: 30,
      temperatureText: "30°",
      precipitationProbability: 0,
    },
    {
      hourText: "9a",
      temperature: 32,
      temperatureText: "32°",
      precipitationProbability: 0,
    },
    {
      hourText: "10a",
      temperature: 35,
      temperatureText: "35°",
      precipitationProbability: 5,
    },
    {
      hourText: "11a",
      temperature: 37,
      temperatureText: "37°",
      precipitationProbability: 10,
    },
    {
      hourText: "12p",
      temperature: 39,
      temperatureText: "39°",
      precipitationProbability: 20,
    },
    {
      hourText: "1p",
      temperature: 41,
      temperatureText: "41°",
      precipitationProbability: 35,
    },
    {
      hourText: "2p",
      temperature: 42,
      temperatureText: "42°",
      precipitationProbability: 50,
    },
    {
      hourText: "3p",
      temperature: 41,
      temperatureText: "41°",
      precipitationProbability: 60,
    },
    {
      hourText: "4p",
      temperature: 39,
      temperatureText: "39°",
      precipitationProbability: 60,
    },
    {
      hourText: "5p",
      temperature: 37,
      temperatureText: "37°",
      precipitationProbability: 45,
    },
    {
      hourText: "6p",
      temperature: 35,
      temperatureText: "35°",
      precipitationProbability: 30,
    },
    {
      hourText: "7p",
      temperature: 34,
      temperatureText: "34°",
      precipitationProbability: 20,
    },
    {
      hourText: "8p",
      temperature: 33,
      temperatureText: "33°",
      precipitationProbability: 10,
    },
    {
      hourText: "9p",
      temperature: 32,
      temperatureText: "32°",
      precipitationProbability: 5,
    },
    {
      hourText: "10p",
      temperature: 31,
      temperatureText: "31°",
      precipitationProbability: 0,
    },
  ],
}

const FORECAST_EVENTS = [
  { timeText: "9:00a", summary: "Dentist appointment" },
  { timeText: "12:15p", summary: "Lunch with a friend" },
  { timeText: "3:30p", summary: "Pick up library holds" },
  { timeText: "5:00p", summary: "Soccer practice" },
] as const

/**
 * Big clock over the day's agenda. Degrades to the clock/weather layout when there are no events.
 *
 * Every story here is the same view under the shared panel controls — switch
 * `Device` to see it on another panel, turn `Dither` on to see what the glass
 * paints, and set the crop numbers to preview a mat.
 */
const meta = {
  title: "Views/Clock (Agenda)",
  argTypes: PANEL_ARG_TYPES,
  args: DEFAULT_PANEL_ARGS,
  render: (args: PanelStoryArgs) =>
    renderPanelStory({ viewName: "Clock (Agenda)", args }),
} satisfies Meta<PanelStoryArgs>

export default meta

type Story = StoryObj<typeof meta>

export const PhatMono: Story = {
  name: "pHAT mono (250x122)",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "inky-phat",
    zoom: 3,
  },
}

export const ImpressionE6: Story = {
  name: "Impression E Ink Spectra 6 (800x480)",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "inky-impression",
  },
}

export const M5PaperMono: Story = {
  name: "M5Paper mono (960x540)",
  args: { ...DEFAULT_PANEL_ARGS, deviceId: "m5paper" },
}

export const ImpressionE6Empty: Story = {
  name: "Impression E Ink Spectra 6 — no events",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "inky-impression",
    isEmpty: true,
  },
}

export const PhatMonoEmpty: Story = {
  name: "pHAT mono — no events",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "inky-phat",
    zoom: 3,
    isEmpty: true,
  },
}

export const M5PaperDithered: Story = {
  name: "M5Paper mono — dithered (no hardware dither)",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "m5paper",
    isDithered: true,
    ditherAlgorithm: "floyd-steinberg",
  },
}

export const Gray4Forecast: Story = {
  name: "Four-gray (800x480) — forecast + agenda",
  render: () => (
    <PanelFrame
      label="Four-gray forecast"
      width={800}
      height={480}
      colorMode="grayscale4"
      zoom={1}
    >
      <ClockAgendaView
        width={800}
        height={480}
        colorMode="grayscale4"
        time="7:30a"
        date="Monday, December 14"
        weekdayShort="MON"
        shortDate="Dec 14"
        temperatureText="30°"
        conditionText="Partly cloudy"
        forecast={FORECAST_FIXTURE}
        events={FORECAST_EVENTS}
      />
    </PanelFrame>
  ),
}

export const M5PaperForecast: Story = {
  name: "M5Paper 16-gray (960x540) — forecast + agenda",
  render: () => (
    <PanelFrame
      label="M5Paper forecast"
      width={960}
      height={540}
      colorMode="grayscale"
      zoom={1}
    >
      <ClockAgendaView
        width={960}
        height={540}
        colorMode="grayscale"
        time="7:30a"
        date="Monday, December 14"
        weekdayShort="MON"
        shortDate="Dec 14"
        temperatureText="30°"
        conditionText="Partly cloudy"
        forecast={FORECAST_FIXTURE}
        events={FORECAST_EVENTS}
      />
    </PanelFrame>
  ),
}
