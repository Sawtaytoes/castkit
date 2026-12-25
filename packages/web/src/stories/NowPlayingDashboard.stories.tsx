import { PHAT_DEVICE } from "@castkit/core/devices/device"
import { NowPlayingDashboard } from "@castkit/views/NowPlayingDashboard"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { PanelFrame } from "../PanelFrame.tsx"
import { DitherPreview } from "../storybook/DitherPreview.tsx"
import {
  DEFAULT_PANEL_ARGS,
  PANEL_ARG_TYPES,
  type PanelStoryArgs,
  renderPanelStory,
} from "../storybook/panelArgs.tsx"

/**
 * Title-anchored now-playing with art beside the text and a date/time footer strip.
 *
 * Every story here is the same view under the shared panel controls — switch
 * `Device` to see it on another panel, turn `Dither` on to see what the glass
 * paints, and set the crop numbers to preview a mat.
 */
const meta = {
  title: "Views/Now Playing (Dashboard)",
  argTypes: PANEL_ARG_TYPES,
  args: DEFAULT_PANEL_ARGS,
  render: (args: PanelStoryArgs) =>
    renderPanelStory({
      viewName: "Now Playing (Dashboard)",
      args,
    }),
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

export const M5PaperDithered: Story = {
  name: "M5Paper mono — dithered (no hardware dither)",
  args: {
    ...DEFAULT_PANEL_ARGS,
    deviceId: "m5paper",
    isDithered: true,
    ditherAlgorithm: "floyd-steinberg",
  },
}

/**
 * A landscape panel with a real gray: art, time, and date in a gray column,
 * the track beside it, and the artist and album wrapping instead of clipping.
 */
export const Gray4ArtColumn: Story = {
  name: "Four-gray (800x480) — gray art column",
  parameters: { controls: { disable: true } },
  render: () => (
    <PanelFrame
      label="Four-gray art column"
      width={800}
      height={480}
      colorMode="grayscale4"
      zoom={1}
    >
      <NowPlayingDashboard
        width={800}
        height={480}
        colorMode="grayscale4"
        title="Morning Light"
        artist="The Quiet Harbor Ensemble/Mira Castellanos"
        album="Songs for a Slow Sunday Original Soundtrack"
        artworkDataUri="/sample-photos/landscape-color.jpg"
        date="Tuesday, December 22"
        time="2:57a"
        isPlaying
      />
    </PanelFrame>
  ),
}

/** A portrait panel stacks the same parts: a gray band, then the track. */
export const Gray4Portrait: Story = {
  name: "Four-gray portrait (480x800) — gray art band",
  parameters: { controls: { disable: true } },
  render: () => (
    <PanelFrame
      label="Four-gray portrait art band"
      width={480}
      height={800}
      colorMode="grayscale4"
      zoom={1}
    >
      <NowPlayingDashboard
        width={480}
        height={800}
        colorMode="grayscale4"
        title="Morning Light"
        artist="The Quiet Harbor Ensemble/Mira Castellanos"
        album="Songs for a Slow Sunday Original Soundtrack"
        artworkDataUri="/sample-photos/landscape-color.jpg"
        date="Tuesday, December 22"
        time="2:57a"
        isPlaying
      />
    </PanelFrame>
  ),
}

/** The first canvas draw must include offline Japanese font glyphs. */
export const JapaneseDithered: Story = {
  name: "Japanese metadata — dithered (250x122)",
  parameters: { controls: { disable: true } },
  render: () => (
    <DitherPreview
      width={250}
      height={122}
      palette={PHAT_DEVICE.palette}
      algorithm="off"
      supersampleFactor={4}
      zoom={3}
      rotation={0}
      isShownAsMounted={false}
    >
      <NowPlayingDashboard
        width={250}
        height={122}
        colorMode="monochrome"
        title="日本語の音楽 ABC123"
        artist="ひらがな カタカナ"
        album="東京 音楽"
        date="Mo-26"
        time="6:17p"
        isPlaying
      />
    </DitherPreview>
  ),
}
