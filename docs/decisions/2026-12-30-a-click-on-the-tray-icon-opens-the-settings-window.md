# A click on the tray icon opens the settings window

Status: Accepted
Date: 2026-12-30
Type: Platform
Supersedes: None
Superseded by: None

## Decision

1. **On Windows and Linux, a left click on the tray icon opens the settings window**, the same window as **Server and settings…**. A double click does the same. If the window is already open or minimized, it comes forward. A Linux tray that opens the menu on a left click, such as GNOME's AppIndicator, keeps doing so: the app never receives that click.
2. **The tray menu opens on a right click.**
3. **macOS keeps the menu on a click.** That is what a menu bar icon does there.

## Context

A left click opened the tray menu, the same as a right click, so opening the app always took a second click in the menu.

## Why

- Other Windows tray apps open their main window on a click and keep the menu on a right click.
- The settings window is CastKit's main window: it lists every window, open or closed, and adds new ones.

## Evidence

Maintainer, 2026-12-30:

> If I double-click this CastKit icon in Windows, I want it to open the viewer. I believe that's this Server and settings option

> Single or double click. However apps usually handle that.

- Code: `packages/desktop/src/trayClicks.ts` (with `trayClicks.test.ts`) and `settingsWindow.ts` (`open`).
