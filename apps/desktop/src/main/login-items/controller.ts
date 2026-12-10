import type {
  LoginAtLoginState,
  LoginItemsApp,
  LoginItemsController,
  LoginItemsControllerDeps
} from '@desktop/main/login-items/types.ts'

/** The Windows-only argument that tells a login launch to keep the window hidden behind the tray. */
export const HIDDEN_LAUNCH_ARGUMENT = '--signet-background'

const supportsLoginItems = (platform: NodeJS.Platform) =>
  platform === 'darwin' || platform === 'win32'

type LoginItemSettings = ReturnType<LoginItemsApp['getLoginItemSettings']>

/** The truthful state of the operating-system login item, including macOS's approval state. */
export const loginStateFromSettings = ({
  platform,
  settings
}: {
  platform: NodeJS.Platform
  settings: LoginItemSettings
}): LoginAtLoginState => {
  if (!supportsLoginItems(platform)) return 'unavailable'
  if (platform === 'darwin') {
    if (settings.status === 'requires-approval') return 'approval-needed'
    if (settings.status === 'not-found') return 'unavailable'
    if (settings.status === 'not-registered') return 'off'

    return settings.openAtLogin ? 'on' : 'off'
  }
  if (!settings.openAtLogin) return 'off'
  const matchingItem = settings.launchItems.find((item) =>
    item.args.includes(HIDDEN_LAUNCH_ARGUMENT)
  )
  if (matchingItem?.enabled === false) return 'off'

  return 'on'
}

/** Starts hidden only when the launch really came from the login item and background mode is ready to be found. */
export const shouldLaunchHidden = ({
  platform,
  argv,
  wasOpenedAtLogin,
  backgroundReady
}: {
  platform: NodeJS.Platform
  argv: string[]
  wasOpenedAtLogin: boolean
  backgroundReady: boolean
}): boolean => {
  if (!backgroundReady) return false
  if (platform === 'win32') return argv.includes(HIDDEN_LAUNCH_ARGUMENT)
  if (platform === 'darwin') return wasOpenedAtLogin

  return false
}

/**
 * The operating-system login item. There is no renderer-owned command here: main writes only Signet's own executable
 * and, on Windows, the fixed hidden-launch argument.
 */
export const createLoginItemsController = ({
  platform,
  app,
  executablePath,
  logger
}: LoginItemsControllerDeps): LoginItemsController => {
  const state = (): LoginAtLoginState => {
    if (!supportsLoginItems(platform)) return 'unavailable'
    try {
      const settings = app.getLoginItemSettings(
        platform === 'win32'
          ? { path: executablePath, args: [HIDDEN_LAUNCH_ARGUMENT] }
          : undefined
      )

      return loginStateFromSettings({ platform, settings })
    } catch (error) {
      logger.warn('could not read the login-item state', { error })

      return 'unavailable'
    }
  }

  return {
    state,
    setEnabled: (enabled) => {
      if (!supportsLoginItems(platform)) return 'unavailable'
      try {
        if (!enabled) {
          app.setLoginItemSettings({ openAtLogin: false })
        } else if (platform === 'win32') {
          app.setLoginItemSettings({
            openAtLogin: true,
            path: executablePath,
            args: [HIDDEN_LAUNCH_ARGUMENT],
            enabled: true
          })
        } else {
          app.setLoginItemSettings({ openAtLogin: true })
        }
      } catch (error) {
        logger.error('could not change the login-item state', {
          enabled,
          error
        })

        return 'unavailable'
      }

      const next = state()
      // Some unsigned macOS copies fail silently. Do not leave the switch claiming a launch that will not happen.
      if (enabled && next === 'off') return 'unavailable'

      return next
    }
  }
}
