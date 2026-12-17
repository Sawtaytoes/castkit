# Wide short overviews set supporting panels side by side

Status: Accepted
Date: 2026-12-17
Type: Product and layout
Supersedes: In [compact music uses wide space and yields to work](2026-10-28-compact-music-uses-wide-space-and-yields-to-work.md), the preference for a wide player
Superseded by: None

## Decision

An adaptive composition that includes compact music scores it in this order:

1. **The player counts at the Music Player's own priority only up to its
   minimum content width**: the card's minimum width less its padding and
   border, by the
   112-pixel compact player height. That is 214 pixels for the standard card.
   Before, the player counted up to 720 pixels at that priority.
2. **Complete upcoming queue rows count next, below every panel**, as the
   October decision set. A long queue never takes room from a printer, rip,
   usage, points, or alert panel.
3. **The player's remaining width counts last**, up to 720 pixels. It breaks a
   tie between layouts that show the same number of songs.
4. **A supporting panel stops earning area at three times its minimum
   rectangle**, not four, when compact music is present. A supporting panel is
   an area-scored panel at priority 1 or lower (`SUPPORTING_PRIORITY`), such as
   points or a runtime plugin panel at its default priority. AI usage already
   stops at its readable 0.65 scale in that case. A panel ranked above
   supporting work, such as a priority-4 server alerts panel, keeps its larger
   share.

The points board also sizes each child's large initial and today's total by the
row's width as well as its height (`min(46cqb, 20cqi)`). A three-digit total in
a narrow column then leaves a short name whole. A longer name, a four-digit
total, or a column narrower than about 300 pixels can still end in an ellipsis.

On a wide short window, AI accounts, points, and compact music therefore sit side
by side in tall columns when a tall music card shows more songs than a wide one.
The music column uses its height for queue rows. When a wide card shows as many
songs, it still wins, as on a 1920x1080 window.

## Consequences

- The idle desk overview with a runtime accounts plugin showed three columns at
  1024x600, 1024x574, 1280x720, and 1400x800 with a long test queue. The
  desk with built-in AI usage also shows three columns at 1024x600.
- **Known limit:** when the queue is short, a wide card can show every song, so
  the layout stacks again. At 1024x600 that happens at about two or fewer
  upcoming songs, and at larger windows with a longer queue. A runtime plugin
  panel in the stacked strip may then hide rows, because CastKit cannot see a
  plugin's content. The layout can change as a queue plays down to that length.
- A music column narrower than 720 pixels uses the narrow compact layout:
  64-pixel artwork and basic transport above the queue. Windows from about
  1280x720 to 1440x900 now choose such a column over the larger artwork,
  waveform seek bar, and volume of a
  [roomy compact music card](2026-12-10-roomy-compact-music-cards-show-larger-artwork-and-full-controls.md)
  when the column shows more songs. A roomy wide card still appears when it
  shows as many songs, such as at 1920x1080.
- A portrait 720x900 window with three supporting panels and about four or more
  upcoming songs uses two rows, not three equal strips. The last panel spans
  the width, so music placed last
  keeps the full width and takes the spare height for its queue. Music placed
  earlier, or with two or four panels, may take a half-width column.
  A small portrait window, such as 576x720, may set AI usage and music side by
  side above the points board.
- A rip panel with compact music can sit beside it on a wide window, not above
  it, when that shows more of both.
- During printing with music ranked below the printers, as by default
  (printers 3, music 0), cameras keep at least their area and detail level, and
  the desk layouts keep their arrangement. Where two arrangements give the
  cameras the same area, queue rows can now choose between them, and a
  supporting row may stop at its three-times limit and leave the extra height to
  camera letterboxing.
- When music is ranked with or above the printers, the printers yield to it as
  that ranking asks. Music may move from a strip below the cameras to a column
  beside them, or take a narrower column. When music shares a priority above the
  printers with another panel, such as priority-4 server alerts, that panel can
  win the shared rank and leave the cameras a much smaller area than before.

## Context

At a 1024x600 desk window, the overview stacked an AI accounts plugin panel,
points, and compact music as full-width strips of about 180, 230, and 138 pixels.
CastKit scored the plugin panel and the points by their rectangles, so wide
strips looked about as good as tall columns. In the strip, the plugin fit only
six of its eight account rows and hid the rest behind a "Show all" link. The
music card showed two upcoming songs beside empty space, because its 720-pixel
player width outranked any queue row. When the window was 26 pixels shorter, the
stack no longer fit, and the composition chose three columns. Those columns
showed every account, the full points board, and ten upcoming songs.

These alternatives were tried and rejected:

- **Capping every area-scored panel's width by its height.** The points board
  then took extra height to make up its lost area, and music shrank to its
  minimum at 1024x600.
- **Capping only runtime plugin panels, detected in the page.** The plugin then
  took extra height instead. Music dropped to its minimum in some windows, and
  the page detection missed panels added after the first render.
- **Counting queue rows at the Music Player's own priority.** A music panel at
  priority 1, the editor's default, or higher let a long queue outweigh points,
  usage, and printers.
- **Capping the player's width credit with no last tie-breaker.** It moved the
  established busy layout's printer rail from 340 to 280 pixels.

## Why

Cards and rows stop at their own sizes, so most of a strip several times wider
than it is tall stays empty. A queue row is information the viewer can read. The
extra width of a short wide player is mostly empty space, so it counts only when
nothing readable differs.

## Evidence

Owner, 2026-12-17, comparing the stacked layout with the three-column layout at
nearly the same size:

> The music area at the bottom has a ton of unused space. […] We could prioritize
> the song player height for it.

> It's superior in every way and utilizes the fact that I have a wider screen.
> I'd like it if we could figure out how to make that normal for me at this size.

> Obviously, if something 3D Prints, then it's different, but for now, that's
> not what's happening right now.

`compositionLayout.test.ts` covers an area-scored panel, points, and compact
music that sit side by side at 996x572, 996x546, and 1244x684. A wide card wins
when it shows a whole short queue, and a portrait 720x900 window keeps music full
width when music is the last panel. With two printers ranked below music at
800x480, music takes the narrowest rail that fits its minimum width, 256 pixels,
not 280. A priority-4 alert panel keeps its full-height column beside music in
portrait. With two printers at 996x572, a long queue leaves the layout unchanged
at music priorities 1, 3, and 4.

`e2e/pluginComposition.spec.ts` installs a fixture plugin that hides rows it
cannot fit. On the real server at 1024x600 and 1024x574, it checks that the
plugin, points, and music sit side by side, every row shows, and at least eight
queue rows show. `e2e/compactMusic.spec.ts` checks the built-in desk at 1024x600:
the three panels share a top edge, every child's name is whole with a
three-digit total, and ten upcoming songs show in one column. At 1920x1080 it
checks that music returns to the wide card. Before and
after images are in `docs/images/wide-short-overview/`, including the two
visual regression shots this change updates: `points-overview-music-idle` at
1024x600 and `points-overview-music-spare-queue` at 576x720.

A local real-server reproduction of the saved desk composition used a runtime
accounts plugin and invented data. Idle, it chose three columns at 1024x600,
1024x574, 1280x720, and 1400x800, with every account row visible. At 1920x1080
it kept the stacked layout with a wide music card. With one printer printing, the layout matched the layout before the
change at those five sizes.
