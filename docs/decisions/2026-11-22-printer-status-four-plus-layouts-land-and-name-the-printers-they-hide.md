# Printer Status's four-plus layouts land and name the printers they hide

- **Status:** Accepted
- **Date:** 2026-11-22
- **Type:** View / layout
- **Supersedes:** in part — [Printer Status adds layouts from four](2026-09-28-printer-status-adds-layouts-from-four.md), for the picture's place in a 2×2 grid narrower than a 1184 px view, which stacks the picture above the facts instead of on the left.
- **Superseded by:** in part — [Printer Status tests cover real panel shapes and fit helpers instead of every pixel cutoff](2026-12-10-printer-status-tests-cover-real-panels-and-fit-helpers-not-every-pixel-cutoff.md), only for the sentence "A test checks both sides of each cutoff." Everything else in this record stands. Also in part — [Printer Status tiles put the text under the picture](2026-12-31-printer-status-tiles-put-the-text-under-the-picture.md), for the 2×2 grid with the picture beside the facts, and for which arrangement a count uses. The rows, the strip, and the dialogs stand.
- **Related:** [Printer Status adds layouts from four](2026-09-28-printer-status-adds-layouts-from-four.md), which this builds; [Camera remains primary; the plate preview is secondary](2026-10-07-camera-remains-primary-and-plate-preview-is-secondary.md), which said that it did not approve these layouts by itself; [A repeating list draws only the rows that finish](2026-09-14-an-agenda-view-draws-only-the-rows-that-finish-on-the-panel.md); [A finished print stays on the glass until the plate is cleared](2026-09-28-a-finished-print-stays-on-the-glass-until-the-plate-is-cleared.md), whose ended lines a narrow row folds as described below.

## Decision

Build the four-or-more Printer Status layouts on the current card. Four
printers use a 2×2 grid. Five or more use one compact row per printer. The
picture stays first in every arrangement, before the facts, as it is for one to
three printers.

Three defects in the first version are fixed, and the fixes are part of the
design:

1. **A row gives each part its own column.** The row reads left to right:
   picture, name and job, the Layer, Finishes and Filament blocks, the band, and
   then Pause and Stop. The first version stacked the band over the buttons in a
   row too short for both, so from seven rows the band sat on Pause and Stop.
2. **Filament keeps room for its count.** In the 2×2 grid, Filament keeps its
   full-width box. In a row, the count moves up beside the `Filament` label and
   reads `2 filaments ›`; the dialog the box opens still lists every slot. The
   first version put Filament in a third of the facts' width, and
   `2 filaments · Details ›` ran out of the first card's box.
3. **A printer that does not fit is named, never dropped in silence.** The view
   measures its card area and draws only the rows that finish on the glass, as
   before. When a printer does not fit, a 36 px strip under the last row says
   `+1 more printer` (or `+N more printers`) and names each hidden printer with
   its number and its percentage or state, tinted like its card. A hidden failed
   print still reads as a failure. The strip costs 42 px and not a whole row, so
   the 1280×720 panel still draws nine rows above it. The chips that fit are a
   glance, and a tap on the strip lists every hidden printer, because a narrow
   panel has room for only one or two chips.

The 2×2 grid and the rows have no room to open a job name in place. A tap on
the job name lists that printer's whole job name, its exact file name, and its
whole fault in a dialog instead. In a row, a fault takes the job name's line
inside the same button. Every dialog on the view holds the keyboard while it is
open, so a keyboard cannot open a second dialog over the first.

The count picks the arrangement. The panel only decides whether it can hold it.
Four printers use rows instead of the grid when the view is under 652 px wide,
or when the card area is too short for two cards: 624 px with the picture
beside the facts, which needs a 1184 px view, or 836 px with the picture above
them. Those widths are a square panel's view; the cutoffs themselves measure
the view's content box, its width less its padding (52 px on a square panel),
so a turned or round panel folds its rows for the width it really has. On a
square touch panel, four printers and up pad 64 px across and 48 px down, so
no control lies under the shell's undrawn navigation edges, and each cutoff is
a view 12 px wider or taller. While a view is held, the 56 px hand-back edges
lie at either side, so the view pads 56 px there. A round panel keeps four
printers and up, and the dialogs, inside the square within the circle. A
narrow view folds a row's columns away in a fixed order; under 300 px the band
moves under the job and each row grows to 84 px, so the name, the state, the
job and the controls all keep room. A failed row keeps its
`Stopped at layer N` line whole, wrapping it if it must, and a finished row
keeps its `Finished` line. The `Ended` time
gives way, whole, in a band 180 px wide or less and in any band too short to
hold it under the stopped line. At 708 px of content or
less (a 760 px square-panel view) the row drops both lines, while the chip, the percentage, and the job name's dialog keep the
state and the stopped layer. On the narrowest rows, Pause and Stop
become Lucide icons with their words kept for assistive tech, as the 2026-09-28
record asked. The state chip and the percentage never fold away. A test checks
both sides of each cutoff.

The stories and pictures for four printers and up name every printer
`Printer N`.

## Context

On 2026-09-28 the owner approved the four-up grid and the five-or-more rows.
They never landed, because they were bundled in #104 with a rejected change to
the printer cameras. #361 held them as a draft while the owner decided whether
they were still wanted.

On 2026-11-22 the owner reviewed a preview of #361 with four, five, six, nine and
ten printers, approved the layouts, and asked for the defects in it to be fixed:
the band over the buttons from seven rows, the filament count past its box, and
a tenth printer missing with nothing on the glass to say so.

## Why

- **A row has no second line to spare.** A 64 px row holds one 48 px button
  height. Anything stacked on the buttons overlaps them, so the band gets a
  column of its own.
- **A wall panel cannot scroll.** Without the strip, a tenth printer was simply
  absent, and nobody at the bench could tell. The strip keeps the rule that a
  row is drawn whole or not at all, and it still says what is missing.
- **The strip is smaller than a row.** A full row would hide a ninth printer to
  report a tenth.
- **A count is not enough on its own.** An independent review found the strip
  saying `+7 more printers` on a 480 px panel while it showed two names. The
  tap makes every hidden name reachable.

## Evidence

Owner, in a private chat (its ID is kept in the private project notes), 2026-11-22, after looking at the #361
preview:

> yes, this is good. Get another root level agent to work on it

> we need to fix those bugs.
