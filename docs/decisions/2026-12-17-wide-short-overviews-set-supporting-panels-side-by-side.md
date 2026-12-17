# Wide short overviews set supporting panels side by side

Status: Accepted
Date: 2026-12-17
Type: Product and layout
Supersedes: In [compact music uses wide space and yields to work](2026-10-28-compact-music-uses-wide-space-and-yields-to-work.md), the preference for a wide player
Superseded by: None

## Decision

An adaptive composition that includes compact music scores it in this order:

1. **The player counts at the Music Player's own priority only up to the width
   its complete controls need** (`COMPLETE_COMPACT_PLAYER_WIDTH`, 240 pixels, by
   the 112-pixel compact player height). Before, the player counted up to
   720 pixels at that priority.
2. **Complete upcoming queue rows count next, below every panel**, as the
   October decision set. A long queue never takes room from a printer, rip,
   usage, or points panel.
3. **The player's width beyond 240 pixels counts last**, up to 720 pixels. It
   breaks a tie between layouts that show the same number of songs.
4. **An area-scored panel stops earning area at three times its minimum
   rectangle**, not four, when compact music is present. AI usage already stops
   at its readable 0.65 scale in that case. Runtime plugin panels and other
   panels without their own fit model are area-scored.

The points board also sizes each child's large initial and today's total by the
row's width as well as its height (`min(46cqb, 20cqi)`). A three-digit total in
a narrow column then leaves the whole name readable.

On a wide short window, AI accounts, points, and compact music therefore sit side
by side in tall columns, not in stacked full-width strips. The music column uses
its height for queue rows. A wide music card still appears when it shows every
upcoming song, or as many songs as a tall card would, as on a 1920x1080 window.

## Consequences

- At 1024x600, 1024x574, 1280x720, and 1400x800, the desk overview with a
  runtime accounts plugin shows three columns. The desk with built-in AI usage
  also shows three columns at 1024x600.
- A music column narrower than 720 pixels uses the narrow compact layout:
  64-pixel artwork and basic transport above the queue. The larger artwork,
  waveform seek bar, and volume of
  [roomy compact music cards](2026-12-10-roomy-compact-music-cards-show-larger-artwork-and-full-controls.md)
  still appear on a wide card with that decision's height, such as at
  1920x1080.
- A portrait 720x900 window keeps the music card full width. When music shares
  a panel priority with the others, the queue takes the spare height instead of
  three equal strips.
- A small portrait window, such as 576x720, may set AI usage and music side by
  side above the points board when that shows more songs.
- A rip panel with compact music can sit beside it on a wide window, not above
  it, when that shows more of both.
- During printing, layouts keep their arrangement. With two printers and music
  ranked with or above them, music may move to a column beside the cameras when
  that gives the cameras more area than a full-width music strip below them.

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
when it shows a whole short queue, and a portrait window keeps fewer than three
columns. With two printers, a long queue leaves the layout unchanged at music
priorities 1, 3, and 4.

`e2e/pluginComposition.spec.ts` installs a fixture plugin that hides rows it
cannot fit. On the real server at 1024x600 and 1024x574, it checks that the
plugin, points, and music sit side by side, every row shows, and at least eight
queue rows show. `e2e/compactMusic.spec.ts` checks the built-in desk at 1024x600:
the three panels share a top edge, every child's name is whole with a
three-digit total, and all ten upcoming songs show in one column. Before and
after images are in `docs/images/wide-short-overview/`, including the two
visual regression shots this change updates: `points-overview-music-idle` at
1024x600 and `points-overview-music-spare-queue` at 576x720.

A local real-server reproduction of the saved desk composition used a runtime
accounts plugin and invented data. Idle, it chose three columns at 1024x600,
1024x574, 1280x720, and 1400x800, with every account row visible. At 1920x1080 it kept the stacked layout with a wide
music card. With one printer printing, the layout matched the layout before the
change at those five sizes.
