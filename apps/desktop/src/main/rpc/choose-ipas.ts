// The file dialog behind "Choose files…" on the Preload page. It runs here, in the main process: the window is
// sandboxed and never sees the file system, it only gets file ids for the paths the user picked.
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'

import type { IpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'
import type { ChooseIpasDeps } from '@desktop/main/rpc/types.ts'
import type { ChooseIpas } from '@signet/rpc'

// The file types' names are the same in every language: this process doesn't know the user's.
const IPA_FILTER = { name: 'IPA / Xcode export', extensions: ['ipa', 'zip'] }

export const createIpaChooser =
  ({
    showOpenDialog,
    files
  }: ChooseIpasDeps & { files: IpaFileRegistry }): ChooseIpas =>
  async (options) => {
    const { canceled, filePaths } = await showOpenDialog({
      properties:
        options?.multiple === false
          ? ['openFile']
          : ['openFile', 'multiSelections'],
      filters: [IPA_FILTER],
      ...(options?.title ? { title: options.title } : {})
    })
    if (canceled) return []
    return (
      await Promise.all(
        filePaths.map(async (path) => {
          const id = files.register(path)
          if (!id) return undefined

          return {
            id,
            name: basename(path),
            size: (await stat(path)).size
          }
        })
      )
    ).filter((file) => file !== undefined)
  }
