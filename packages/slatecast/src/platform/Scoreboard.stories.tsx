import type { ActiveScoreboard } from "@castkit/sdk/scoreboard"
import type {
  Decorator,
  StoryObj,
} from "@storybook/preact-vite"
import type { ComponentChildren } from "preact"
import { useEffect, useState } from "preact/hooks"
import {
  CHECK_NOTICE,
  LONG_NOTICE,
  makeScoreboard,
  makeScoreboardOrder,
  makeScoreboardPlayers,
  SAYS_NOTICE,
} from "./__fixtures__/scoreboardFixture.ts"
import {
  type DisplayProperties,
  DisplayPropertiesContext,
} from "./displayProperties.ts"
import { ScoreboardView } from "./ScoreboardView.tsx"
import "../styles.css"
import "./platform.css"

/** The palette variables resolve on `<html>`, so the scheme goes there. */
const DarkScheme = ({
  children,
}: {
  children: ComponentChildren
}) => {
  document.documentElement.dataset.scheme = "dark"
  // Leaves the next story the unstamped document it expects.
  useEffect(
    () => () => {
      delete document.documentElement.dataset.scheme
    },
    [],
  )
  return <>{children}</>
}
const withDarkScheme: Decorator = (Story) => (
  <DarkScheme>
    <Story />
  </DarkScheme>
)

const meta = {
  title: "Views/Scoreboard",
  parameters: { layout: "fullscreen" },
  decorators: [withDarkScheme],
}
export default meta
type Story = StoryObj<typeof meta>

/**
 * One panel of a fixed size. The view measures its own box to choose a
 * layout, so the sized box is the whole panel here.
 */
const ScoreboardStage = ({
  game = {},
  width,
  height,
  repaint = "instant",
}: {
  game?: Partial<ActiveScoreboard>
  width: number
  height: number
  repaint?: DisplayProperties["repaint"]
}) => {
  const [now] = useState(() => Date.now())
  return (
    <main
      class="platform"
      style={{ width, height, overflow: "hidden" }}
    >
      <DisplayPropertiesContext.Provider
        value={{ repaint }}
      >
        <ScoreboardView
          data={makeScoreboard(game)}
          now={now}
        />
      </DisplayPropertiesContext.Provider>
    </main>
  )
}

/** The score alone fills a small square panel. */
export const Scores: Story = {
  render: () => (
    <ScoreboardStage width={480} height={480} />
  ),
}

/** A game with a track also shows who is where in the race. */
export const RaceWide: Story = {
  render: () => (
    <ScoreboardStage
      width={800}
      height={480}
      game={{ order: makeScoreboardOrder(5) }}
    />
  ),
}

/** Words that the referee says in the room of the game. */
export const RefereeSays: Story = {
  render: () => (
    <ScoreboardStage
      width={800}
      height={480}
      game={{
        order: makeScoreboardOrder(5),
        notices: [SAYS_NOTICE],
      }}
    />
  ),
}

/** Something at the table that a person must settle. */
export const PleaseCheck: Story = {
  render: () => (
    <ScoreboardStage
      width={480}
      height={320}
      game={{ notices: [CHECK_NOTICE] }}
    />
  ),
}

/** A long answer to a question about the rules stays whole. */
export const LongAnswer: Story = {
  render: () => (
    <ScoreboardStage
      width={1280}
      height={720}
      game={{ notices: [LONG_NOTICE, CHECK_NOTICE] }}
    />
  ),
}

/** A value with a label, for a game without points. */
export const NotPoints: Story = {
  render: () => (
    <ScoreboardStage
      width={480}
      height={480}
      game={{
        players: makeScoreboardPlayers(2).map((player) => ({
          ...player,
          value: "2",
          label: "of 3 lit",
        })),
      }}
    />
  ),
}

/** The final score with its winner. */
export const FinalScore: Story = {
  render: () => (
    <ScoreboardStage
      width={800}
      height={480}
      game={{
        subtitle: "Final score",
        result: "Amber wins",
        players: makeScoreboardPlayers(4).map(
          (player, index) => ({
            ...player,
            isTurn: false,
            isWinner: index === 0,
          }),
        ),
      }}
    />
  ),
}

/**
 * A slow panel leaves out the referee's words, because they are gone before
 * the panel has drawn them. It keeps what a person must settle.
 */
export const SlowPanel: Story = {
  render: () => (
    <ScoreboardStage
      width={800}
      height={480}
      repaint="slow"
      game={{ notices: [SAYS_NOTICE, CHECK_NOTICE] }}
    />
  ),
}
