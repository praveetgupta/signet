// The file dialog behind "Choose files…" on the Preload page. It runs here, in the main process: the window is
// sandboxed and never sees the file system, it only gets the paths the user picked.
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'

import type { ChooseIpasDeps } from '@desktop/main/rpc/types.ts'
import type { ChooseIpas } from '@signet/rpc'

// The file type's name is the same in every language: this process doesn't know the user's.
const IPA_FILTER = { name: 'IPA', extensions: ['ipa'] }

export const createIpaChooser =
  ({ showOpenDialog }: ChooseIpasDeps): ChooseIpas =>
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
    return Promise.all(
      filePaths.map(async (path) => ({
        path,
        name: basename(path),
        size: (await stat(path)).size
      }))
    )
  }
