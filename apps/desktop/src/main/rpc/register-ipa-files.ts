// Registers a dropped file's path in main. Only the preload may know this channel; it sends a real dropped file's
// path and gives the page back just the registered id.
import type { IpcMain } from 'electron'

import type { IpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'
import { IPA_FILE_REGISTRATION_CHANNEL } from '@desktop/shared/file-references.ts'

export const serveIpaFileRegistration = (
  ipc: Pick<IpcMain, 'handle'>,
  files: IpaFileRegistry
): void => {
  ipc.handle(IPA_FILE_REGISTRATION_CHANNEL, (_event, path: unknown) =>
    typeof path === 'string' ? (files.register(path) ?? null) : null
  )
}
