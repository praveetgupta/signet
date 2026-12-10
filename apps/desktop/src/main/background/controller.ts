import type { Tray } from 'electron'

import type {
  BackgroundController,
  BackgroundControllerDeps
} from '@desktop/main/background/types.ts'

const supportsBackgroundMode = (platform: NodeJS.Platform) =>
  platform === 'darwin' || platform === 'win32'

/** Without a usable tray the last window closing ends the app off macOS; behind a tray the app is still open. */
export const shouldQuitWhenAllWindowsClose = ({
  platform,
  backgroundReady
}: {
  platform: NodeJS.Platform
  backgroundReady: boolean
}): boolean => platform !== 'darwin' && !backgroundReady

/**
 * The main-process owner of close-to-background mode. Closing the window is only intercepted when the user opted in
 * and a tray/menu-bar icon really exists, so a tray failure can never leave the app impossible to open again.
 */
export const createBackgroundController = ({
  preference,
  platform,
  openWindow,
  allWindows,
  trayIconPath,
  templateIconPath,
  Tray: TrayConstructor,
  Menu,
  nativeImage,
  logger
}: BackgroundControllerDeps): BackgroundController => {
  const supported = supportsBackgroundMode(platform)
  let tray: Tray | undefined

  const showWindow = () => {
    const window = allWindows()[0]
    if (!window) {
      openWindow()
      return
    }
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  const destroyTray = () => {
    tray?.destroy()
    tray = undefined
  }

  const createTray = () => {
    if (!supported || tray) return
    const image = nativeImage.createFromPath(
      platform === 'darwin' ? templateIconPath : trayIconPath
    )
    // `createFromPath` answers an empty image for a missing or unreadable file. Treating that as a failure is
    // essential here: hiding behind an invisible icon would make the running app hard to find.
    if (image.isEmpty()) throw new Error('the tray icon image is empty')
    if (platform === 'darwin') image.setTemplateImage(true)
    const created = new TrayConstructor(image)
    tray = created
    try {
      created.setToolTip('Signet')
      created.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open Signet', click: showWindow },
          { type: 'separator' },
          { role: 'quit' }
        ])
      )
      // Windows trays conventionally open the app on a left click and the menu on a right click. On macOS the
      // menu-bar extra itself opens the menu, so a click listener there can fight the menu instead.
      if (platform === 'win32') created.on('click', showWindow)
    } catch (error) {
      destroyTray()
      throw error
    }
  }

  if (supported && preference.isEnabled()) {
    try {
      createTray()
    } catch (error) {
      // The preference stays saved: the tray may only be unavailable in this desktop session. Until it exists,
      // shouldHideOnClose is false, so the window still closes normally rather than trapping the user.
      logger.error('could not create the background-mode tray icon', { error })
    }
  }

  return {
    isEnabled: () => supported && preference.isEnabled(),
    setEnabled: (enabled) => {
      if (!supported) {
        preference.setEnabled(false)
        return
      }
      if (enabled) {
        try {
          createTray()
        } catch (error) {
          logger.error('could not create the background-mode tray icon', {
            error
          })
          throw error
        }
        try {
          preference.setEnabled(true)
        } catch (error) {
          destroyTray()
          throw error
        }
      } else {
        preference.setEnabled(false)
        // A window can only be hidden while the tray existed. Before taking that tray away, bring a window back;
        // otherwise the app would become impossible to see or quit.
        showWindow()
        destroyTray()
      }
    },
    shouldHideOnClose: () =>
      supported && preference.isEnabled() && tray !== undefined,
    destroy: destroyTray
  }
}
