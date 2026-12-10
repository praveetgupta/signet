// DownloadStore on disk: each entry is written to a temporary file and renamed into place only after it has been
// verified, so the cache never contains a partial or tampered download.
import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import type { DownloadStore } from '@signet/catalog'

/** Cache keys become nested paths; anything outside a safe character set is replaced. */
const safePath = (key: string): string =>
  key
    .split('/')
    .map((part) => part.replace(/[^A-Za-z0-9._+-]/g, '_').replace(/^\.+/, '_'))
    .filter((part) => part.length > 0)
    .join('/')

export const createFileDownloadStore = (root: string): DownloadStore => {
  const pathOf = (key: string) => join(root, safePath(key))
  const partialPathOf = (key: string) => `${pathOf(key)}.partial`

  const writePartial = async (
    key: string,
    stream: ReadableStream<Uint8Array>,
    offset: number
  ): Promise<void> => {
    const path = partialPathOf(key)
    await mkdir(dirname(path), { recursive: true })
    if (offset > 0) {
      const actual = await stat(path)
        .then((entry) => (entry.isFile() ? entry.size : 0))
        .catch(() => 0)
      if (actual !== offset)
        throw new Error(
          `partial download has ${actual} bytes, not the expected ${offset}`
        )
    }
    await pipeline(
      Readable.fromWeb(stream as Parameters<typeof Readable.fromWeb>[0]),
      createWriteStream(path, { flags: offset === 0 ? 'w' : 'a' })
    )
  }

  return {
    get: async (key) => {
      const path = pathOf(key)
      try {
        if (!(await stat(path)).isFile()) return undefined
      } catch {
        return undefined
      }
      return nodeFileSource(path)
    },
    put: async (key, stream, verify) => {
      const path = pathOf(key)
      const temporary = `${path}.partial-${randomUUID()}`
      await mkdir(dirname(path), { recursive: true })
      try {
        await pipeline(
          Readable.fromWeb(stream as Parameters<typeof Readable.fromWeb>[0]),
          createWriteStream(temporary)
        )
        await verify()
        await rename(temporary, path)
      } catch (error) {
        await rm(temporary, { force: true })
        throw error
      }
      return nodeFileSource(path)
    },
    partial: async (key) => {
      const path = partialPathOf(key)
      try {
        if (!(await stat(path)).isFile()) return undefined
      } catch {
        return undefined
      }
      return nodeFileSource(path)
    },
    putPartial: writePartial,
    completePartial: async (key) => {
      const path = pathOf(key)
      await rm(path, { force: true })
      await rename(partialPathOf(key), path)
      return nodeFileSource(path)
    },
    deletePartial: async (key) => {
      await rm(partialPathOf(key), { force: true })
    },
    delete: async (key) => {
      await rm(pathOf(key), { force: true })
    }
  }
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Removes interrupted-download bytes too old to be worth keeping. Completed cache entries are never touched. */
export const cleanupInterruptedDownloads = async (
  root: string,
  olderThanMs = WEEK_MS,
  now = Date.now()
): Promise<number> => {
  let names: string[]
  try {
    names = await readdir(root, { recursive: true })
  } catch {
    return 0
  }
  let removed = 0
  for (const name of names) {
    const base = name.split(/[\\/]/).pop() ?? name
    if (!base.endsWith('.partial') && !base.includes('.partial-')) continue
    const path = join(root, name)
    const entry = await stat(path).catch(() => undefined)
    if (!entry?.isFile() || now - entry.mtimeMs <= olderThanMs) continue
    await rm(path, { force: true }).catch(() => {})
    removed += 1
  }

  return removed
}
