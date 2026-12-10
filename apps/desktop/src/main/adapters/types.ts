export type DownloadCacheEviction = {
  readonly scannedBytes: number
  readonly removedFiles: number
  readonly removedBytes: number
  readonly failedFiles: number
}

export type EvictDownloadCacheOptions = {
  /** The entry just written or otherwise known to be needed now. */
  readonly protect?: string
  /** Recently used entries are kept even when they are the oldest; it also avoids deleting a file an install just opened. */
  readonly minimumAgeMs?: number
  readonly now?: number
}

export type FileDownloadStoreOptions = {
  /** Soft least-recently-used cap for completed entries; undefined leaves the cache unbounded. */
  readonly maxBytes?: number
  readonly minimumEvictAgeMs?: number
  readonly onEvicted?: (result: DownloadCacheEviction) => void
  readonly onEvictionError?: (error: unknown) => void
}

export type CompletedCacheEntry = {
  readonly path: string
  readonly size: number
  readonly mtimeMs: number
}
