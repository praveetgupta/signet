// DownloadStore on disk: each entry is written to a temporary file and renamed into place only after it has been
// verified, so the cache never contains a partial or tampered download. Completed entries can be bounded by a
// least-recently-used soft cap; hidden interrupted-download bytes are handled only by their age-based cleanup.
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  utimes
} from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import type {
  CompletedCacheEntry,
  DownloadCacheEviction,
  EvictDownloadCacheOptions,
  FileDownloadStoreOptions
} from '@desktop/main/adapters/types.ts'
import type { DownloadStore } from '@signet/catalog'

/** Cache keys become nested paths; anything outside a safe character set is replaced. */
const safePath = (key: string): string =>
  key
    .split('/')
    .map((part) => part.replace(/[^A-Za-z0-9._+-]/g, '_').replace(/^\.+/, '_'))
    .filter((part) => part.length > 0)
    .join('/')

const canonical = (path: string): string => resolve(path)

const activeUses = new Map<string, number>()

const acquireUse = (path: string): void => {
  const key = canonical(path)
  activeUses.set(key, (activeUses.get(key) ?? 0) + 1)
}

const releaseUse = (path: string): void => {
  const key = canonical(path)
  const count = activeUses.get(key) ?? 0
  if (count <= 1) activeUses.delete(key)
  else activeUses.set(key, count - 1)
}

const inUse = (path: string): boolean =>
  (activeUses.get(canonical(path)) ?? 0) > 0

/** Every stream or random read marks its cache entry as active until the file handle closes. */
const trackedFileSource = async (path: string) => {
  const source = await nodeFileSource(path)

  return {
    ...source,
    stream: () => {
      acquireUse(path)
      try {
        const file = createReadStream(path)
        file.once('close', () => releaseUse(path))
        return Readable.toWeb(file) as ReadableStream<Uint8Array>
      } catch (error) {
        releaseUse(path)
        throw error
      }
    },
    slice: async (start: number, end: number) => {
      acquireUse(path)
      try {
        return await source.slice(start, end)
      } finally {
        releaseUse(path)
      }
    }
  }
}

const touch = async (path: string): Promise<void> => {
  const now = new Date()
  await utimes(path, now, now).catch(() => {})
}

const isInterruptedName = (name: string): boolean => {
  const base = name.split(/[\\/]/).pop() ?? name

  return base.endsWith('.partial') || base.includes('.partial-')
}

const isMissing = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 'ENOENT'

export const DOWNLOAD_CACHE_MINIMUM_EVICT_AGE_MS = 60 * 60 * 1000

const noEviction = (): DownloadCacheEviction => ({
  scannedBytes: 0,
  removedFiles: 0,
  removedBytes: 0,
  failedFiles: 0
})

const completedEntries = async (
  root: string
): Promise<CompletedCacheEntry[] | undefined> => {
  let names: string[]
  try {
    names = await readdir(root, { recursive: true })
  } catch {
    return undefined
  }

  const entries: CompletedCacheEntry[] = []
  for (const name of names) {
    if (isInterruptedName(name)) continue
    const path = join(root, name)
    const entry = await lstat(path).catch(() => undefined)
    if (entry?.isFile())
      entries.push({ path, size: entry.size, mtimeMs: entry.mtimeMs })
  }

  return entries
}

const removable = (
  entry: CompletedCacheEntry,
  protect: string | undefined,
  minimumAgeMs: number,
  now: number
): boolean =>
  canonical(entry.path) !== protect &&
  !inUse(entry.path) &&
  now - entry.mtimeMs >= minimumAgeMs

const removeEntry = async (
  entry: CompletedCacheEntry
): Promise<'removed' | 'missing' | 'failed'> => {
  try {
    await rm(entry.path, { force: true })
    return 'removed'
  } catch (error) {
    return isMissing(error) ? 'missing' : 'failed'
  }
}

/**
 * Removes the oldest completed entries until the cache fits `maxBytes`. This is deliberately a soft cap:
 * active, recent and protected entries are kept, hidden resumable downloads are never touched, and removal
 * failures are reported rather than allowed to break the download that triggered eviction.
 */
export const evictDownloadCache = async (
  root: string,
  maxBytes: number,
  options: EvictDownloadCacheOptions = {}
): Promise<DownloadCacheEviction> => {
  if (!Number.isFinite(maxBytes) || maxBytes < 0) return noEviction()
  const entries = await completedEntries(root)
  if (!entries) return noEviction()

  const scannedBytes = entries.reduce((sum, entry) => sum + entry.size, 0)
  let total = scannedBytes
  if (total <= maxBytes)
    return {
      scannedBytes,
      removedFiles: 0,
      removedBytes: 0,
      failedFiles: 0
    }

  const now = options.now ?? Date.now()
  const minimumAgeMs =
    options.minimumAgeMs ?? DOWNLOAD_CACHE_MINIMUM_EVICT_AGE_MS
  const protect = options.protect ? canonical(options.protect) : undefined
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs || a.path.localeCompare(b.path))

  let removedFiles = 0
  let removedBytes = 0
  let failedFiles = 0
  for (const entry of entries) {
    if (total <= maxBytes) break
    if (!removable(entry, protect, minimumAgeMs, now)) continue
    const removal = await removeEntry(entry)
    if (removal === 'failed') {
      failedFiles += 1
      continue
    }
    total -= entry.size
    if (removal === 'missing') continue
    removedFiles += 1
    removedBytes += entry.size
  }

  return {
    scannedBytes,
    removedFiles,
    removedBytes,
    failedFiles
  }
}

export const createFileDownloadStore = (
  root: string,
  options: FileDownloadStoreOptions = {}
): DownloadStore => {
  const pathOf = (key: string) => join(root, safePath(key))
  const partialPathOf = (key: string) => `${pathOf(key)}.partial`
  const bounded =
    options.maxBytes !== undefined &&
    Number.isFinite(options.maxBytes) &&
    options.maxBytes >= 0

  const evictAfterWrite = async (path: string): Promise<void> => {
    if (!bounded || options.maxBytes === undefined) return
    try {
      const result = await evictDownloadCache(root, options.maxBytes, {
        protect: path,
        ...(options.minimumEvictAgeMs === undefined
          ? {}
          : { minimumAgeMs: options.minimumEvictAgeMs })
      })
      if (result.removedFiles > 0 || result.failedFiles > 0)
        options.onEvicted?.(result)
    } catch (error) {
      options.onEvictionError?.(error)
    }
  }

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
    // Write every received chunk before reading the next. `pipeline` destroys the file stream when the network
    // stream fails, which can discard the very buffered bytes a resumable partial download exists to keep.
    const file = await open(path, offset === 0 ? 'w' : 'a')
    try {
      const reader = stream.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        let written = 0
        while (written < value.length) {
          const { bytesWritten } = await file.write(value, written)
          if (bytesWritten === 0)
            throw new Error('partial download write made no progress')
          written += bytesWritten
        }
      }
    } finally {
      await file.close()
    }
  }

  return {
    get: async (key) => {
      const path = pathOf(key)
      try {
        if (!(await stat(path)).isFile()) return undefined
      } catch {
        return undefined
      }
      // `mtime` is the cache entry's least-recently-used time; it is refreshed before the bytes are read.
      await touch(path)
      return trackedFileSource(path)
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
      await evictAfterWrite(path)
      return trackedFileSource(path)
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
      await evictAfterWrite(path)
      return trackedFileSource(path)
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
    if (!isInterruptedName(name)) continue
    const path = join(root, name)
    const entry = await stat(path).catch(() => undefined)
    if (!entry?.isFile() || now - entry.mtimeMs <= olderThanMs) continue
    await rm(path, { force: true }).catch(() => {})
    removed += 1
  }

  return removed
}
