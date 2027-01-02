import type { ContractData } from "@castkit/sdk/contracts"
import {
  type ActiveScoreboard,
  getActiveScoreboard,
  getScoreboardEndMs,
} from "@castkit/sdk/scoreboard"
import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { useDisplayProperties } from "./displayProperties.ts"
import {
  type BoxSize,
  chooseRaceLayout,
  chooseScoreRows,
  getIsSideBySide,
  getNoticeScale,
  getScoreboardFontSize,
  MAXIMUM_ROW_HEIGHT,
} from "./scoreboardLayout.ts"
import "./scoreboard.css"

type Notice = NonNullable<
  ActiveScoreboard["notices"]
>[number]
/** The referee's words and how long the producer keeps them up. */
const SAYS_LIFETIME_MS = 20_000
/** A turn is short, so a panel that draws for half a minute names none. */
const TURN_LIFETIME_MS = 30_000
const NOTICE_TITLES: Record<Notice["kind"], string> = {
  says: "The referee says",
  check: "Please check",
}

const getColorStyle = (color: number | undefined) =>
  ({
    "--scoreboard-color": color
      ? `var(--color-categorical-${color}-solid)`
      : "var(--color-border-strong)",
    "--scoreboard-tint": color
      ? `var(--color-categorical-${color}-surface)`
      : "var(--surface)",
    "--scoreboard-ink": color
      ? `var(--color-categorical-${color}-content)`
      : "var(--fg)",
  }) as JSX.CSSProperties

/** The size of an element's own box, as the panel gives it. */
const useBoxSize = () => {
  const element = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<BoxSize>({
    width: 0,
    height: 0,
  })
  useEffect(() => {
    const box = element.current
    if (!box) return
    const measure = () =>
      setSize((previous) =>
        previous.width === box.clientWidth &&
        previous.height === box.clientHeight
          ? previous
          : {
              width: box.clientWidth,
              height: box.clientHeight,
            },
      )
    const frame = { id: 0 }
    measure()
    // The text size follows the box and changes the boxes inside it, so a
    // new size waits for the next frame instead of looping in this one.
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame.id)
      frame.id = requestAnimationFrame(measure)
    })
    observer.observe(box)
    return () => {
      cancelAnimationFrame(frame.id)
      observer.disconnect()
    }
  }, [])
  return { element, size }
}

/**
 * The game to show, by the display's own clock. That clock may be wrong, so the
 * time since the message came counts too.
 */
const useActiveScoreboard = ({
  data,
  now,
}: {
  data: ContractData["scoreboard.v1"] | undefined
  now: number
}) => {
  const expiresAtMs = data?.isActive ? data.expiresAtMs : 0
  const received = useRef({ expiresAtMs, atMs: now })
  if (received.current.expiresAtMs !== expiresAtMs)
    received.current = { expiresAtMs, atMs: now }
  const endMs = getScoreboardEndMs({
    expiresAtMs,
    receivedAtMs: received.current.atMs,
  })
  return now < endMs
    ? getActiveScoreboard({ data, now })
    : undefined
}

const Players = ({
  players,
  fontSize,
  hasTurn,
}: {
  players: ActiveScoreboard["players"]
  fontSize: number
  hasTurn: boolean
}) => {
  const { element, size } = useBoxSize()
  const { columns, largeValueSize, scale, visibleCount } =
    chooseScoreRows({
      ...size,
      players,
      fontSize,
    })
  return (
    <div ref={element} class="scoreboard-scores">
      <ol
        class="scoreboard-players"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          fontSize: `${scale}em`,
          "--scoreboard-row-height": `${MAXIMUM_ROW_HEIGHT}em`,
        }}
      >
        {players.slice(0, visibleCount).map((player) => (
          <li
            key={player.id}
            class="scoreboard-player"
            data-turn={String(
              hasTurn && Boolean(player.isTurn),
            )}
            data-winner={String(Boolean(player.isWinner))}
            style={getColorStyle(player.color)}
          >
            {player.place ? (
              <span class="scoreboard-place">
                {player.place}.
              </span>
            ) : null}
            <span class="scoreboard-who">
              <span class="scoreboard-name">
                {player.name}
              </span>
              {hasTurn && player.isTurn ? (
                <small>Turn</small>
              ) : null}
            </span>
            <span
              class="scoreboard-value"
              data-large={String(largeValueSize !== null)}
            >
              <strong
                style={
                  largeValueSize === null
                    ? undefined
                    : { fontSize: `${largeValueSize}em` }
                }
              >
                {player.value}
                {player.isUnsure ? (
                  <span title="Not sure">?</span>
                ) : null}
              </strong>
              {player.label ? (
                <small>{player.label}</small>
              ) : null}
            </span>
          </li>
        ))}
        {size.height > 0 &&
        visibleCount < players.length ? (
          <li class="scoreboard-more">
            and {players.length - visibleCount} more
          </li>
        ) : null}
      </ol>
    </div>
  )
}

const Race = ({
  order,
  racersPerRow,
  scale,
}: {
  order: NonNullable<ActiveScoreboard["order"]>
  racersPerRow: number
  scale: number
}) => (
  <ol
    class="scoreboard-race"
    aria-label="The order of the race"
    style={{
      fontSize: `${scale}em`,
      "--scoreboard-racers": order.length,
      "--scoreboard-racers-per-row": racersPerRow,
    }}
  >
    {order.map((racer, index) => (
      <li
        key={racer.id}
        data-out={String(Boolean(racer.isOut))}
        style={getColorStyle(racer.color)}
      >
        <small>
          {racer.isOut
            ? "Out"
            : `${racer.place ?? index + 1}.`}
          {racer.isUnsure ? "?" : ""}
        </small>
        <span>{racer.name}</span>
      </li>
    ))}
  </ol>
)

/**
 * The score of a game that people play in another room, to be read from
 * across this one. Notices stand above the scores and never cover them. It
 * knows no game: every word on it comes from the producer.
 */
export const ScoreboardView = ({
  data,
  now,
}: {
  data: ContractData["scoreboard.v1"] | undefined
  now: number
}) => {
  const { isValueFresh } = useDisplayProperties()
  const { element, size } = useBoxSize()
  const game = useActiveScoreboard({ data, now })
  const isSideBySide = getIsSideBySide(size)
  const fontSize = getScoreboardFontSize(size)
  const notices = (game?.notices ?? []).filter(
    (notice) =>
      notice.kind !== "says" ||
      isValueFresh(SAYS_LIFETIME_MS),
  )
  // A small panel shows one notice whole instead of two in pieces.
  const visibleNotices = notices.slice(
    0,
    isSideBySide && size.height >= 600 ? 2 : 1,
  )
  const hiddenCount = notices.length - visibleNotices.length
  const order = game?.order ?? []
  const hasRace =
    order.length > 0 &&
    (isSideBySide || visibleNotices.length === 0)
  const notes = visibleNotices.map((notice, index) => (
    <div
      key={notice.id}
      class="scoreboard-notice"
      data-kind={notice.kind}
      role="status"
      style={{
        fontSize: `${getNoticeScale({ text: notice.text, isSideBySide })}em`,
      }}
    >
      <small>
        {NOTICE_TITLES[notice.kind]}
        {hiddenCount > 0 &&
        index === visibleNotices.length - 1
          ? ` (and ${hiddenCount} more)`
          : ""}
      </small>
      <p>{notice.text}</p>
    </div>
  ))
  const race = hasRace ? (
    <Race
      order={order}
      {...chooseRaceLayout({
        names: order.map(({ name }) => name),
        // Beside the scores each racer has a row of their own.
        width: isSideBySide ? 0 : size.width,
        fontSize,
      })}
    />
  ) : null
  return (
    <div
      ref={element}
      class="scoreboard"
      data-side-by-side={String(isSideBySide)}
      style={{ fontSize: `${fontSize}px` }}
    >
      {game ? (
        <>
          <header class="scoreboard-header">
            <h2>{game.title}</h2>
            {game.subtitle ? <p>{game.subtitle}</p> : null}
          </header>
          {game.result ? (
            <p class="scoreboard-result">{game.result}</p>
          ) : null}
          <div class="scoreboard-body">
            {isSideBySide ? null : notes}
            {isSideBySide ? null : race}
            <Players
              players={game.players}
              fontSize={fontSize}
              hasTurn={isValueFresh(TURN_LIFETIME_MS)}
            />
            {isSideBySide && (notes.length > 0 || race) ? (
              <div class="scoreboard-side">
                {notes}
                {race}
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div class="platform-empty">
          <h2>No game right now</h2>
        </div>
      )}
    </div>
  )
}
