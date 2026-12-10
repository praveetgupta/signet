import type { Logger } from '@signet/kernel'

/** Stable Windows notification identities, including Action Center activation across restarts. */
export const WINDOWS_APP_USER_MODEL_ID = 'io.github.praveetgupta.signet'
export const TOAST_ACTIVATOR_CLSID = '{6c7953c1-d690-52f8-ae55-0e98f3e31780}'

export type WindowsNotificationIdentityApp = {
  setAppUserModelId(id: string): void
  setToastActivatorCLSID(id: string): void
}

/** Registers both identities before the first toast; either failing must not stop the app or the other. */
export const registerWindowsNotificationIdentity = (
  app: WindowsNotificationIdentityApp,
  logger: Logger
): void => {
  const register = (name: string, write: () => void) => {
    try {
      write()
    } catch (error) {
      logger.warn('could not register the Windows notification identity', {
        error,
        name
      })
    }
  }

  register('app-user-model-id', () =>
    app.setAppUserModelId(WINDOWS_APP_USER_MODEL_ID)
  )
  register('toast-activator-clsid', () =>
    app.setToastActivatorCLSID(TOAST_ACTIVATOR_CLSID)
  )
}
