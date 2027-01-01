# Printer Status adds layouts from four

- **Status:** Accepted
- **Date:** 2026-09-28 (landed 2026-11-22)
- **Type:** View / layout
- **Supersedes:** [Printer Status gives each active printer a column](2026-09-23-printer-status-gives-each-active-printer-a-column.md), for counts four and above only.
- **Superseded by:** in part — [Printer Status's four-plus layouts land and name the printers they hide](2026-11-22-printer-status-four-plus-layouts-land-and-name-the-printers-they-hide.md), for the picture's place in a 2×2 grid: a grid narrower than a 1184 px view stacks each card's picture above its facts. Also in part — [Printer Status tiles put the text under the picture](2026-12-31-printer-status-tiles-put-the-text-under-the-picture.md), where every printer fits as a tile.
- **Related:** [Printer Status's four-plus layouts land and name the printers they hide](2026-11-22-printer-status-four-plus-layouts-land-and-name-the-printers-they-hide.md), which records the 2026-11-22 approval to build these layouts on the current card, the three fixes, the `+N more` strip, and when a panel too small for the 2×2 grid gives four printers rows instead.

## Decision

The existing one-, two- and three-printer layouts stay unchanged. Four printers
use a 2×2 grid (where a panel cannot hold two cards of facts, four printers use
rows instead; see the 2026-11-22 record in Related). Each card puts the print preview on the left and the printer
facts on the right. Five or more printers use compact rows. Each row keeps the
print preview, printer state, job name, progress, finish, and Pause or Resume
and Stop controls.

The Pi Touch Display 2 landscape profile is 1280×720. At that size, control
labels stay visible. Narrow screens use control icons while keeping the labels
in the accessibility tree. The view draws only complete rows and keeps the
printer order from Home Assistant.

## Context

This record was first written on the #104 branch on 2026-09-28. That branch was
closed for an unrelated, rejected change, so the record did not reach `master`
until the layouts were built again in 2026-11.

The first four-or-more proposal changed the two- and three-printer layouts and
did not show print previews in the compact rows. The owner approved the four-up
grid and the five-or-more layout, with a print preview and controls in every
row, while asking that the two- and three-printer layouts stay as they were.

## Why

- Four cards fit in a two-row, two-column grid with a readable image and facts.
- A row list gives five or more active printers space for the print preview and
  controls on the primary 1280×720 display.
- The 64 px row budget prevents the panel from drawing a partial card.

## Evidence

Owner, in a private chat (its ID is kept in the private project notes), 2026-09-28:

> Why are we changing the 3-print and 2-print views?

> The 4-print view and up are fine. You can implement those.

Owner, in a private chat (its ID is kept in the private project notes), 2026-09-27:

> In the 5+ view, there's room to show the image of what's printing and some
> controls. It's important to have those. They can be icons rather than only
> labels depending on screen width. Also note, this would primarily display on
> the Pi Touch Display 2 first and foremost.
