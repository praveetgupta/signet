// The download cache as the user manages it: completed catalog/direct IPAs and hidden interrupted-download state.
// Everything it touches stays below the fixed cache root chosen by the desktop composition root.
import { lstat, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { DownloadCache, DownloadCacheStats } from '@signet/rpc'

const empty = (): DownloadCacheStats => ({ bytes: 0, files: 0 })

export const createFileDownloadCache = (root: string): DownloadCache => {
  const stats = async (): Promise<DownloadCacheStats> => {
    let names: string[]
    try {
      names = await readdir(root, { recursive: true })
    } catch {
      return empty()
    }
    let bytes = 0
    let files = 0
    for (const name of names) {
      const entry = await lstat(join(root, name)).catch(() => undefined)
      if (!entry?.isFile()) continue
      bytes += entry.size
      files += 1
    }

    return { bytes, files }
  }

  return {
    stats,
    clear: async () => {
      const removed = await stats()
      let names: string[]
      try {
        names = await readdir(root)
      } catch {
        return removed
      }
      let failure: unknown
      await Promise.all(
        names.map((name) =>
          rm(join(root, name), { recursive: true, force: true }).catch(
            (error: unknown) => {
              if (failure === undefined) failure = error
            }
          )
        )
      )
      if (failure !== undefined) throw failure

      return removed
    }
  }
}
