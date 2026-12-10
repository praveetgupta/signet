// Exposes only the background-mode preference, as two boolean methods. The page receives neither ipcRenderer nor the
// preference file's location.
import type { BackgroundModeBridgeDeps } from '@desktop/preload/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_GLOBAL,
  BACKGROUND_MODE_SET_CHANNEL,
  type BackgroundModeBridge
} from '@desktop/shared/background-mode.ts'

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
        .then(() => undefined)
  }

  contextBridge.exposeInMainWorld(BACKGROUND_MODE_GLOBAL, backgroundMode)
}
