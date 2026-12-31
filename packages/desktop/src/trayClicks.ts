/** The part of Electron's `Tray` that the clicks need. */
type ClickableTray = {
  on: {
    (eventName: "click", listener: () => void): unknown
    (
      eventName: "double-click",
      listener: () => void,
    ): unknown
  }
  popUpContextMenu: () => void
}

/**
 * What a left click on the tray icon does. On Windows and Linux it opens the
 * settings window, as other tray apps open their main window; the menu stays
 * on a right click. On macOS a click on a menu bar icon opens its menu.
 */
export const connectTrayClicks = ({
  tray,
  platform,
  openSettings,
}: {
  tray: ClickableTray
  platform: NodeJS.Platform
  openSettings: () => void
}) => {
  if (platform === "darwin") {
    tray.on("click", () => {
      tray.popUpContextMenu()
    })
    return
  }
  tray.on("click", openSettings)
  // Windows sends `click` for the first press of a double click and
  // `double-click` for the second. The second press gives the focus back to
  // the taskbar, so bring the settings window forward again.
  tray.on("double-click", openSettings)
}
