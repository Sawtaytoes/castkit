# Gray panels get a tonal role scale

- **Status:** Accepted
- **Date:** 2026-12-14
- **Type:** Product behavior / View layout
- **Supersedes:**
  - [2026-09-17-the-m5paper-is-sent-sixteen-gray-levels-not-one-bit.md](2026-09-17-the-m5paper-is-sent-sixteen-gray-levels-not-one-bit.md):
    only the point that a view lays out for `grayscale` exactly as it does for
    `monochrome`, with one ink for every role. The sixteen-level palette,
    the firmware decode, and the driver patch stand.
  - [2026-12-14-uc8179-panels-on-the-gray4-driver-get-four-gray-levels.md](2026-12-14-uc8179-panels-on-the-gray4-driver-get-four-gray-levels.md):
    only the same point for `grayscale4`. The four-level palette, its values,
    and the `slow` repaint inference stand.
- **Superseded by:** None

## Decision

**A view names the job an ink does, and the panel's color mode picks a value
that lands exactly on one of the panel's levels.** The roles are in
`packages/views/src/toneRoles.ts` (`getToneRoles`):

| Role | Used for | monochrome | grayscale4 | grayscale (16) | spectra6 |
| --- | --- | --- | --- | --- | --- |
| `ink` | event summaries, the temperature on an agenda | 0 | 0 | 0 | black |
| `anchor` | a clock face, a headline date, the temperature beside a clock | 0 | 0 | 0 | accent blue |
| `label` | an event's time | 0 | 85 | 85 | accent blue |
| `secondaryText` | the date under a clock, the weather condition | 0 | 85 | 85 | black |
| `rule` | the agenda box border | none | 144 | 153 | none |
| `band` | the fill behind the next event | none | none | 204 | none |

- **A gray row is derived, not typed.** `buildGrayToneRoles` snaps three
  targets (85 for secondary text, 153 for a rule, 204 for a band) onto the
  panel's own gray levels. A target that lands on ink or paper means the
  panel has no gray for that role. Secondary text then falls back to ink, and
  a rule or band is dropped. A future gray panel (eight levels, 256) gets a
  correct row from its levels alone.
- **Every value is an exact palette entry.**
  `packages/render/src/toneRolesPalette.test.ts` checks each role against
  `PALETTE_BY_COLOR_MODE`. A value between two levels reaches the glass as a
  dithered stipple, and text never needs dithering.
- **Spectra 6 is unchanged.** It keeps the
  [2026-09-14 accent rule](2026-09-14-a-reflective-panels-chrome-is-dark-on-paper-and-the-accent-ink-carries-the-emphasis.md):
  the event times and the clock take the blue. Spectra 6 has no gray, so its
  secondary text is black.
- **Gray text is 85, never 144.** On four levels, 144 text is too faint.

Clock (Agenda) on every color mode:

- **The "Today" heading is gone**, on every panel size and mode. Photo Frame
  (Agenda) loses its identical heading too; the rule above its list already
  marks where the agenda starts.
- **Agenda rows are left-aligned** inside a block that the page centers. The
  compact pHAT branch and Agenda already did this.
- **The next event is marked.** A mode with a band (16 grays) gives the row a
  204 fill with dark text on it, never reversed text. A mode without one
  (monochrome, `grayscale4`, Spectra 6) draws a short ink bar at the row's
  left edge.
- **A mode with a rule gray draws a thin rounded box around the agenda**:
  144 on `grayscale4`, 153 on 16 grays.

The roles also apply to Agenda, Clock (Weather), and Photo Frame (Agenda), so
the date, the weather condition, and the event times look the same on the
same panel. Monochrome and Spectra 6 text colors are unchanged in all of them.

## Context

The owner looked at Clock (Agenda) on an 800x480 `grayscale4` panel. The
panel showed only black text. The rows were also centered, which staggered
the times. Three tone candidates were rendered through the real Satori and
quantize pipeline for monochrome, `grayscale4`, and `grayscale`:

- A: gray secondary text
- B: gray accent
- C: light-gray structure with a next-event band

The owner then chose a combination of B and C.

## Why

- **The owner asked for tone.** All-black text wastes the levels the panel
  paints, and a dense view loses its hierarchy.
- **85 keeps the clock and the summaries at full black.** The gray takes the
  supporting text and the time labels, so the eye lands on the clock and on
  what is happening.
- **The 144 band on `grayscale4` did not separate the next event clearly
  enough.** The owner saw that in the preview, so four levels mark the next
  event with an ink bar instead, which has full contrast. The band snaps to
  paper on four levels, which is how the table drops it without a special
  case.
- **The bar does not move the text.** Every row carries the bar's width,
  painted or not, so the times stay in one column.

## Evidence

> "First, the "TODAY" heading should be gone altogether. It's too noisy
> anyway. Other devices do some graphical UI changes to make it work better.
> Lots of good ideas for the final design. B Gray4 looks good. I also think we
> have a shot at C for 16-gray, but for 4-gray, it looks like, in the preview,
> there's not enough contrast in the background of the current event vs the
> upcoming one. If we could combine B and C where the date is lighter gray,
> time is black, time is lighter gray, "partly cloudy" weather is lighter
> gray, I think we'd have it. When I say "lighter gray", there are 3 shades,
> so that's up to you to pick the right one since we have 3 grays to choose
> from."

— owner, 2026-12-14, after reading the candidate composite.

> "I'm curious if we have Grayscale versions of our views. I believe they're
> just B&W. [...] And different screens use different levels of gray. This
> one has 4, the M5Paper has 16. I think we should account for those
> different modes. [...] An all-black-text version of the view with this much
> data is lacking is what I'm saying. Also, I think all the agenda events
> should be left-aligned. It's weird to have them center-aligned. Like the
> agenda box itself could be center-aligned, but each entry should probably
> be left-aligned."

— owner, 2026-12-14, the request.

- Before and after, Clock (Agenda), sample data, every color mode:
  ![Clock (Agenda) before and after on monochrome, grayscale4, grayscale, the M5Paper, and Spectra 6](../images/2026-12-14-clock-agenda-gray-tone-roles-before-after.png)
- Renders through the real pipeline (`renderDeviceImage`, floyd-steinberg,
  supersample 2) hold only palette levels: 2 values on monochrome, 4 on
  `grayscale4`, and 16 on `grayscale`. At 4x zoom, gray text interiors are
  solid 85. Only the one-pixel anti-alias edge dithers, and black text has
  that same edge.
- `packages/views/src/toneRoles.test.ts` pins every mode's row.
  `packages/render/src/toneRolesPalette.test.ts` holds each value to its
  palette. `packages/views/src/agendaRowFit.test.ts` still draws the same
  row counts on the M5Paper, the Impression, and the pHAT, and it checks that
  no "Today" heading is drawn.
- This record does not validate the 85, 144, and 204 grays on the glass. The
  2026-09-17 record asked for a step wedge on the glass before a tone
  language. If a level reads differently on the panel than in the preview,
  change the target in `GRAY_ROLE_TARGETS`. Each role then moves to a
  different panel level.
