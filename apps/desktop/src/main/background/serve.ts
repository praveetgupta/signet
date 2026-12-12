import type { IpcMain } from 'electron'

import type { BackgroundController } from '@desktop/main/background/types.ts'
import type { LoginItemsController } from '@desktop/main/login-items/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
  BACKGROUND_MODE_REVEAL_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL,
  LOGIN_AT_LOGIN_GET_CHANNEL,
  LOGIN_AT_LOGIN_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'

/** The background IPC answers the preload may ask for; no paths or process details cross the bridge. */
export const serveBackgroundMode = (
  ipc: Pick<IpcMain, 'handle'>,
  background: BackgroundController,
  loginItems: LoginItemsController,
  reveal: () => void
): void => {
  ipc.handle(BACKGROUND_MODE_GET_CHANNEL, () => background.isEnabled())
  ipc.handle(BACKGROUND_MODE_SET_CHANNEL, (_event, enabled: unknown) => {
    background.setEnabled(enabled === true)
  })
  ipc.handle(BACKGROUND_MODE_OPEN_LABEL_CHANNEL, (_event, label: unknown) => {
    background.setOpenLabel(label)
  })
  ipc.handle(BACKGROUND_MODE_REVEAL_CHANNEL, () => {
    reveal()
  })
  ipc.handle(LOGIN_AT_LOGIN_GET_CHANNEL, () => loginItems.state())
  ipc.handle(LOGIN_AT_LOGIN_SET_CHANNEL, (_event, enabled: unknown) =>
    loginItems.setEnabled(enabled === true)
  )
}
