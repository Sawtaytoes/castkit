# Printer Status tiles put the text under the picture

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** View / layout
- **Supersedes:** in part:
  - [Printer Status adds layouts from four](2026-09-28-printer-status-adds-layouts-from-four.md), for the layout that four or more printers use where every printer fits as a tile.
  - [Printer Status's four-plus layouts land and name the printers they hide](2026-11-22-printer-status-four-plus-layouts-land-and-name-the-printers-they-hide.md), for the 2×2 grid with the picture beside the facts, which is removed, and for "the count picks the arrangement". The rows, the `+N more` strip, the stacked 2×2 grid, the dialogs, and the edge padding all stand.
- **Superseded by:** —
- **Related:** [Printer layouts fit sections in priority order](2026-09-30-printer-layouts-fit-sections-in-priority-order.md); [A finished print stays on the glass until the plate is cleared](2026-09-28-a-finished-print-stays-on-the-glass-until-the-plate-is-cleared.md).

## Decision

1. **Four or more printers are tiles.** A tile is the picture, with every word and
   control under it: one line of facts (Layer, Finishes, and Filament), then a strip
   with the name over the job, the progress band, and Pause and Stop. Only the state
   chip stands on the picture's corner, and in a narrow tile the printer's number on
   the other one, so the printer's name keeps its width. Pause and Stop stay between
   48 and 56 px tall, as
   [printer actions stop growing](2026-10-01-printer-actions-stop-growing-before-camera-and-facts.md)
   says.
2. **The screen picks the grid.** The view takes the grid of two or more columns that
   draws the largest pictures with every tile at least 380 px wide and 204 px tall. A
   grid with more columns must make the picture over 15% larger to win. The 1280×720
   workbench panel draws four printers in 2×2, five and six in 3×2, and seven to nine
   in 3×3.
3. **A screen that cannot show every printer as a tile keeps the earlier layouts.**
   Tiles never hide a printer. Four printers use the stacked 2×2 grid where it fits,
   and otherwise every printer is a compact row, with the `+N more` strip when rows run
   out too. So the workbench panel shows ten printers as nine rows and the strip.
4. **Layer and filament stay on the card.** A tile is never so small that it drops
   them. A narrow row still drops them, as before, and the details dialog keeps them.
   A fault, or how a print ended, takes the line of facts on its own tile.
5. **The 2×2 grid with the picture beside the facts is removed.** Every screen that
   could hold it can hold tiles.

## Context

When the owner approved the four-or-more layouts, they asked whether all the text could
go at the bottom to use more of the screen. A preview compared the layouts of the time
(A) with a strip under the picture (B), a strip over the picture (C), and tiles for five
or more printers (D).

The preview moved layer and filament into the details. The owner asked to keep them on
the card where they fit, so the tile has the line of facts the preview did not. That
line costs the picture 34 px of height.

## Why

- **The pictures grow.** On the workbench panel, the square plate picture goes from
  219 px to 226 px for four printers, from 93 px to 226 px for six, and from 54 px to
  113 px for nine.
- **Rows hold more printers.** A row needs 64 px of height and a tile needs 204 px, so
  rows are the better use of a screen that cannot show everything.
- **One tile serves every count.** Four printers and nine printers use the same markup
  and the same rules, sized by the tile itself.

## Evidence

Owner, in a private chat, 2026-11-28:

> We could even put all the text at the bottom to use even more screen real estate.

Owner, in the same private chat, 2026-12-31, choosing the layout:

> B & D, but we can still use A's layout if our screen is too small. It's a good fallback because it has more space for lots of items in a list-style view when you can't fully display everything. Really depends on screen size and resolution.

On the layer count and the filament:

> If we can keep them on the card, do that, if not, put them in details.
