// Exposes only background behavior preferences, the login item's small state union and one no-input reveal action.
// The page receives neither ipcRenderer nor the settings' locations.
import type { BackgroundModeBridgeDeps } from '@desktop/preload/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_GLOBAL,
  BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
  BACKGROUND_MODE_REVEAL_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL,
  LOGIN_AT_LOGIN_GET_CHANNEL,
  LOGIN_AT_LOGIN_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'
import type {
  BackgroundModeBridge,
  LoginAtLoginState
} from '@desktop/shared/types.ts'

const asLoginState = (value: unknown): LoginAtLoginState =>
  value === 'on' ||
  value === 'off' ||
  value === 'approval-needed' ||
  value === 'unavailable'
    ? value
    : 'unavailable'

export const exposeBackgroundMode = ({
  contextBridge,
  ipcRenderer
}: BackgroundModeBridgeDeps) => {
  const backgroundMode: BackgroundModeBridge = {
    isEnabled: async () =>
      (await ipcRenderer.invoke(BACKGROUND_MODE_GET_CHANNEL)) === true,
    setEnabled: (enabled) =>
      ipcRenderer
        .invoke(BACKGROUND_MODE_SET_CHANNEL, enabled === true)
        .then(() => undefined),
    setOpenLabel: (label) =>
      ipcRenderer
        .invoke(BACKGROUND_MODE_OPEN_LABEL_CHANNEL, label)
        .then(() => undefined),
    reveal: () =>
      ipcRenderer.invoke(BACKGROUND_MODE_REVEAL_CHANNEL).then(() => undefined),
    loginState: async () =>
      asLoginState(await ipcRenderer.invoke(LOGIN_AT_LOGIN_GET_CHANNEL)),
    setLoginEnabled: async (enabled) =>
      asLoginState(
        await ipcRenderer.invoke(LOGIN_AT_LOGIN_SET_CHANNEL, enabled === true)
      )
  }

  contextBridge.exposeInMainWorld(BACKGROUND_MODE_GLOBAL, backgroundMode)
}
