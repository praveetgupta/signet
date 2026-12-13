import type { Hash } from 'node:crypto'

import type { FileSource } from '@signet/kernel'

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

/** Resume facts kept beside a hidden direct-IPA partial, because the URL itself does not carry a trustworthy size. */
export type DirectDownloadMetadata = {
  readonly version: 1
  readonly size: number
  readonly etag?: string
  readonly lastModified?: string
}

export type DirectResumeState = {
  readonly metadata?: DirectDownloadMetadata
  readonly received: number
  readonly hash: Hash
  readonly file?: FileSource
  readonly sha256?: string
}

export type DirectResumeSelection = {
  readonly key: string
  readonly resume: DirectResumeState
  readonly cached?: { readonly file: FileSource; readonly sha256: string }
}

export type DirectBodyAnswer = {
  readonly body: ReadableStream<Uint8Array>
  readonly offset: number
  readonly metadata: DirectDownloadMetadata | undefined
}

/** `true` filters every host; `public-hosts` filters public-looking hosts while explicit local endpoints stay reachable. */
export type PublicOnlyMode = boolean | 'public-hosts'
