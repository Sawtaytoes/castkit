# Wide short overviews set supporting panels side by side

Status: Accepted
Date: 2026-12-17
Type: Product and layout
Supersedes: In [compact music uses wide space and yields to work](2026-10-28-compact-music-uses-wide-space-and-yields-to-work.md), the preference for a wide player and the rule that the queue ranks below the player
Superseded by: None

## Decision

An adaptive composition makes two scoring changes in `compositionLayout.ts`.

1. **A runtime plugin panel earns width only up to three times its content
   height** (`UNMODELED_PANEL_ASPECT_LIMIT`). CastKit cannot see a plugin's
   content, so it scores the panel by its rectangle. Width beyond that limit no
   longer counts. Built-in panels keep their existing scoring, because their own
   fit models already describe their content.
2. **Each complete upcoming queue item counts at the Music Player's own
   priority** (`QUEUE_ITEM_SCORE_AREA`: one 40-pixel queue row across the
   player's 240-pixel minimum width). Before, the queue counted only after every
   other section. Now a tall music card that shows many songs can outweigh a wide
   card that shows few. A card needs to show about five more songs to outweigh
   the difference between a 720-pixel player and a narrow one. The player still
   appears before any queue row, and every higher-priority panel still fits
   first.

On a wide short window, AI accounts, points, and compact music therefore sit side
by side in tall columns, not in stacked full-width strips. The music column uses
the full height for its queue. A wide compact Music Player card still appears
when it shows as many songs as a tall card would, as on a 1920x1080 window.
Layouts during printing keep their existing arrangement.

## Context

At a 1024x600 desk window, the overview stacked an AI accounts plugin panel,
points, and compact music as full-width strips of about 180, 230, and 138 pixels.
CastKit scored the plugin panel by its rectangle, so a 995x183 strip looked larger
than a 324x571 column. In the strip, the plugin fit only six of its eight account
rows and hid the rest behind a "Show all" link. The music card showed two upcoming
tracks beside empty space, because a 720-pixel player outscored a narrow card with
ten queue rows. When the window was 26 pixels shorter, the stack no longer fit and
the composition chose three columns. Those columns showed every account, the full
points board, and ten upcoming tracks.

Capping every area-scored panel, including the points board, was tried first and
rejected. The points board then took extra height to make up its lost area, and
music shrank to its minimum at 1024x600. Capping the player's width credit was
also rejected. It moved the established busy layout's printer rail from 340 to
280 pixels.

## Why

Cards and rows stop at their own sizes, so most of a strip several times wider
than it is tall stays empty. A queue row is information the viewer can read. The
extra width of a short wide player is mostly empty space.

## Evidence

Owner, 2026-12-17, comparing the stacked layout with the three-column layout at
nearly the same size:

> The music area at the bottom has a ton of unused space. […] We could prioritize
> the song player height for it.

> It's superior in every way and utilizes the fact that I have a wider screen.
> I'd like it if we could figure out how to make that normal for me at this size.

> Obviously, if something 3D Prints, then it's different, but for now, that's
> not what's happening right now.

`compositionLayout.test.ts` covers a runtime plugin panel, points, and compact
music that sit side by side at 996x572, 996x546, and 1244x684, and stack in a
portrait window. It also covers a built-in panel that still stacks. `e2e/pluginComposition.spec.ts`
installs a fixture plugin that hides rows it cannot fit. It checks, on the real
server at 1024x600 and 1024x574, that the plugin, points, and music sit side by
side, every row shows, and at least eight queue rows show. Before and after
images are in `docs/images/wide-short-overview/`. A local
real-server reproduction of the saved desk composition used a runtime plugin
panel and invented data. Before the change, it stacked strips at 1024x600,
1280x720, and 1400x800 and hid three account rows. After the change, it chose
three columns at those sizes and at 1024x574, with every account row visible.
At 1920x1080 it kept the wide music card. Layouts during printing were identical
before and after at all five sizes. The existing real-server desk, Room Overview,
points, AI usage, and rip specs pass unchanged, including the pinned busy layout.
