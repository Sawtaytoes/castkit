# A temperature label never covers the line of its graph

- **Status:** Accepted
- **Date:** 2027-01-01
- **Type:** View layout
- **Supersedes:** In [A portrait panel stacks Clock (Agenda) and Now Playing](2026-12-24-a-portrait-panel-stacks-the-agenda-and-now-playing.md), only the rule that a label that cannot slide clear covers the line behind it
- **Superseded by:** None

## Decision

On a portrait panel's hourly graph, a temperature label has no background, and it keeps
at least 4 px from the middle of the line on every side.

- When the line is still under a label after it slides, the label moves up until it is
  clear.
- If the label would have to rise more than its own height, and the line does not fall on
  either side of its dot, it goes under the dot instead. The curve gives up a little height
  for it. This is for a deep dip, and for the bottom of a sudden drop.
- The first and last hours, a label wider than the space for it, and a chart too short to
  give up the height keep the label over the dot, clear of the line, at any distance.

Landscape graphs are unchanged.

## Context

A dip has the line on both sides of the label, so there is no side to slide to. The
label had a box in the paper color, and the box cut a gap into the line on each side.

## Why

The line is the graph. A gap in it looks like a drawing fault.

## Evidence

- Owner, chat, 2027-01-01, about the 41° label on a 480x800 four-gray panel: "It's got
  this white box around it messing with the outline. That's not good". Then: "Otherwise,
  this vertical version of the same view looks great!"
- [Before and after](../images/2027-01-01-temperature-label-clears-the-line.png).
- Tests: `ForecastChart.test.ts` in `packages/views/src`.
