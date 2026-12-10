import type { IpcMain } from 'electron'

import type { BackgroundController } from '@desktop/main/background/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'

/** The two background-mode IPC answers the preload may ask for; no paths or process details cross the bridge. */
export const serveBackgroundMode = (
  ipc: Pick<IpcMain, 'handle'>,
  background: BackgroundController
): void => {
  ipc.handle(BACKGROUND_MODE_GET_CHANNEL, () => background.isEnabled())
  ipc.handle(BACKGROUND_MODE_SET_CHANNEL, (_event, enabled: unknown) => {
    background.setEnabled(enabled === true)
  })
}
