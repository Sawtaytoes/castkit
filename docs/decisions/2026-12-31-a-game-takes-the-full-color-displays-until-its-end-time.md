# A game takes the full-color displays until its end time

Status: Accepted
Date: 2026-12-31
Type: Display behavior
Supersedes: None
Superseded by: None

## Decision

1. **The contract `scoreboard.v1` and the Scoreboard view know no game.** The producer sends every name, value, and notice. A value is text with an optional label, so a game without points needs no change here.
2. **A game that is played takes a display by itself.** It goes before the assigned screen (clock, agenda, photos, music). It goes after temporary views, recipes, and room timers.
3. **`all` in "Automatic displays" means every registered display with full color and an `instant` or `fast` repaint.** The room timers accept it too. A display can still be named by its ID.
4. **Every active message has an end time.** CastKit gives the display back at that moment, even when the producer sent nothing more.
5. **A person who uses a display keeps it.** A touch or a spoken view command holds the display for 30 seconds, and the display's "View hold" switch holds it until it is off. Room timers do not step back.
6. **The game never turns a display on and never changes its brightness.** It only chooses what is drawn.

## Context

The owner asked for the current score and the notices of a game referee on the displays of all rooms, before the time and the agenda. Until now only room timers could take a display by themselves, and only on displays named one by one.

## Why

- A list of IDs goes wrong when a display is added. The two properties that decide are color and repaint, so `all` reads them and names no display.
- A timer was set for one room and needs a person at one moment. A game shows in every room and can wait a few minutes there.
- A producer can stop at any time. A score without an end time would then hold every display in the house.
- A game takes hours. Without the hold, a swipe to the music would change a view that nobody sees until the game ends.
- The "View hold" switch already meant that a person or an app holds a display on a view, so no new setting is needed.
- A dark display in a bedroom is a choice of the person who sleeps there.

## Evidence

- `packages/server/src/platform/automaticView.test.ts` and `deviceOverrides.test.ts` hold the order and the return of the display.
- `e2e/scoreboard.spec.ts` swipes on a display during a game, over the real server.
- `packages/slatecast/src/platform/ScoreboardView.test.tsx` checks that eight players and seven racers fit on four panel sizes.
- Pictures: [the Scoreboard view](../scoreboard-view.md).
