# Scoreboard view

The score of a game that people play now, on the displays of the other rooms.
CastKit knows no game and counts nothing. A producer that follows the game
sends every word and number, and CastKit draws them.

![A race on a 480 x 480 panel: the racers in order above four players and their scores](images/2026-12-31-scoreboard-race-480x480.png)

![Words of the referee beside the scores on an 800 x 480 panel](images/2026-12-31-scoreboard-says-800x480.png)

![A problem to settle above the scores on a 480 x 320 panel](images/2026-12-31-scoreboard-check-480x320.png)

![Two players in a game without points: each value has its own label](images/2026-12-31-scoreboard-not-points-480x480.png)

All names and numbers in these pictures are fixture data.

## Set it up

1. Add a channel of the type `scoreboard.v1`. With the MQTT source, set its
   topic to the one your producer writes. Let the producer retain the message,
   so a restart of CastKit does not lose the game.
2. Add a view with the **Scoreboard** panel and bind the channel.
3. Set **Automatic displays** (`automaticDeviceIds`) to `all`, or to display
   IDs with commas between them. Leave it empty to show the view only where
   you choose it.

`all` means every registered display that has full color and repaints at
`instant` or `fast`. It leaves out ePaper panels, because a score changes too
often for them. A new display that fits needs no change of the settings.

## What it takes the display from

From the most important to the least:

1. a temporary view, such as a camera alert or a view that a person chose;
2. an open recipe;
3. a running room timer;
4. a view that somebody uses at this moment (see below);
5. **the game**;
6. what the display normally shows: the clock, the agenda, photos, music.

When the game ends, the display goes back to what it had. The game only
changes what a display draws. It never turns a display on and never makes it
brighter, so a display that is dark for the night stays dark.

### A person can use the display during a game

A game can take hours, so it steps back while somebody uses the display:

- A swipe, a tap on a control, or a command on the display's command topic,
  such as a spoken one, keeps the game away for 30 seconds. Each touch starts
  the time again. The command `view_release` ends it at once.
- While the display's **View hold** switch is on, the game stays away without
  an end. An automation can turn it on, for example while something lies on a
  scale that has its view on this display.

A new score never takes the display back early. A view that an automation
selects without the switch does not hold the display.

## The message

```ts
{ isActive: false }
```

```ts
{
  isActive: true,
  expiresAtMs: 1767225600000, // nothing shows the score from this moment
  title: "Lantern Derby",
  subtitle: "Round 3",         // optional
  players: [
    {
      id: "seat-1",
      name: "Amber",
      place: 1,                // null when nobody can tell who is ahead
      value: "2",              // text; the producer formats it
      label: "of 3 lit",       // optional; leave it out for points
      isUnsure: false,         // draws a question mark
      isTurn: true,
      isWinner: false,
      color: 6,                // 1–10, a categorical color of the theme
    },
  ],
  order: [                     // optional; racers from first to last
    { id: "fern", name: "Fern", place: 1, isOut: false, color: 5 },
  ],
  result: "Amber wins",        // optional
  notices: [                   // optional; the most important one first
    { id: "n1", kind: "says", text: "Race 2 is over." },
    { id: "n2", kind: "check", text: "Teal has moved twice." },
  ],
}
```

- **Every active message has an end time.** A producer that stops cannot hold
  a display. Send the score again before `expiresAtMs` while the game goes on.
  No message shows for longer than 15 minutes after it came, also when the
  clock of the producer or of a display is wrong.
- **`says`** holds words that the referee has just said. The producer takes
  them out after about 20 seconds.
- **`check`** holds a problem that a person must settle. It stays until the
  producer takes it out.
- Everyone in the house can read these displays. A producer must not send
  anything that a player hides from the others, such as the cards in a hand.

## What fits

The view measures its own box.

- All players show in the largest text that holds them. When that text would
  be too small to read across a room, long names lose their end first. Only
  then do the last players become "and 3 more".
- The player whose turn it is has a whole row in their color. The word "Turn"
  stands there only when it fits beside the whole name. In a duel, the
  numbers take the empty space.
- A wide box puts the race and the notices beside the scores. A small one puts
  them above, and leaves the race out while a notice shows. Racers with long
  names, and more than five racers, stand in two rows.
- A long notice gets smaller words before it loses any. A small panel shows
  one notice and counts the others.
- By the [freshness rule](display-properties.md#the-freshness-rule), a `slow`
  panel leaves out `says` notices, and a `super-slow` panel also names no
  turn.
