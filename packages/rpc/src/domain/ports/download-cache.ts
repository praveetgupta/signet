import type { DownloadCacheStats } from '@rpc/domain/types.ts'

/** The host's cache of downloaded IPAs and resumable interrupted downloads. */
export type DownloadCache = {
  /** Bytes and files currently in the cache, including hidden interrupted downloads. */
  stats(): Promise<DownloadCacheStats>
  /** Empties the cache and reports how much was removed. */
  clear(): Promise<DownloadCacheStats>
}
