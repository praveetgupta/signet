// Downloading a resolved release: refuse what cannot be verified, stream it into the download store while hashing,
// and keep it only when the length and SHA-256 match. Temporary network/server failures start over; the store never holds an unverified file.

import { sha256 } from '@noble/hashes/sha2.js'

import type {
  DownloadOptions,
  DownloadProgress,
  DownloadResult
} from '@catalog/application/types.ts'
import type { ResolvedRelease } from '@catalog/domain/release.ts'
import type { CatalogDeps } from '@catalog/types.ts'
import {
  compact,
  ErrorCode,
  type FileSource,
  isTransientHttpStatus,
  retry,
  SignetError,
  toHex
} from '@signet/kernel'

const cacheKey = (release: ResolvedRelease): string =>
  [
    release.appId,
    release.channel,
    release.version,
    release.sha256,
    release.fileName
  ].join('/')

const SHA256_HEX = /^[0-9a-f]{64}$/

const assertDownloadable = (
  deps: CatalogDeps,
  release: ResolvedRelease
): void => {
  // Releases cross the IPC boundary, so the type alone does not guarantee a checksum.
  if (!SHA256_HEX.test(release.sha256)) {
    throw new SignetError(ErrorCode.ChecksumMissing, {
      message: 'release has no valid checksum',
      data: { appId: release.appId }
    })
  }
  if (!release.url.startsWith('https://')) {
    throw new SignetError(ErrorCode.DownloadFailed, {
      message: 'release URL is not HTTPS',
      data: { appId: release.appId }
    })
  }
  if (
    release.size !== undefined &&
    release.size > deps.config.maxDownloadBytes
  ) {
    throw new SignetError(ErrorCode.DownloadFailed, {
      message: 'file is larger than allowed',
      data: { size: release.size }
    })
  }
}

const requestBodyOnce = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  signal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> => {
  const response = await deps.http.request(
    compact({
      method: 'GET' as const,
      url: release.url,
      headers: { 'User-Agent': 'Signet', Accept: 'application/octet-stream' },
      signal
    })
  )
  if (response.status === 200) return response.body
  await response.body.cancel().catch(() => {})
  throw new SignetError(
    response.status === 404
      ? ErrorCode.ReleaseSourceGone
      : ErrorCode.DownloadFailed,
    {
      message: `download answered HTTP ${response.status}`,
      data: { status: response.status, host: new URL(release.url).host }
    }
  )
}

const retryableDownloadFailure = (error: unknown): boolean => {
  if (!(error instanceof SignetError)) return false
  if (error.code === ErrorCode.Offline) return true
  if (error.code !== ErrorCode.DownloadFailed) return false

  const { status, received } = error.data ?? {}

  return (
    (typeof status === 'number' && isTransientHttpStatus(status)) ||
    // A connection that ends cleanly early otherwise looks final; the verified file is never kept, so start again.
    typeof received === 'number'
  )
}

/** Passes bytes through while counting and hashing them, and checks the result at the end. */
const verifier = (
  deps: CatalogDeps,
  release: ResolvedRelease,
  onProgress?: (progress: DownloadProgress) => void
) => {
  const hash = sha256.create()
  let received = 0
  const stream = new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      received += chunk.byteLength
      if (received > deps.config.maxDownloadBytes)
        throw new SignetError(ErrorCode.DownloadFailed, {
          message: 'download exceeds the size limit',
          data: { size: deps.config.maxDownloadBytes }
        })
      hash.update(chunk)
      onProgress?.(compact({ received, total: release.size }))
      controller.enqueue(chunk)
    }
  })
  const verify = async (): Promise<void> => {
    if (release.size !== undefined && received !== release.size) {
      throw new SignetError(ErrorCode.DownloadFailed, {
        message: `incomplete download: ${received} of ${release.size} bytes`,
        data: { received, total: release.size }
      })
    }
    if (toHex(hash.digest()) !== release.sha256) {
      throw new SignetError(ErrorCode.ChecksumMismatch, {
        message: 'the downloaded file does not match its published checksum',
        data: { appId: release.appId, version: release.version }
      })
    }
  }

  return { stream, verify, received: () => received }
}

const hashCached = async (
  file: FileSource
): Promise<{ readonly sha256: string; readonly size: number }> => {
  const hash = sha256.create()
  let size = 0
  const reader = file.stream().getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      hash.update(value)
    }
  } finally {
    reader.releaseLock()
  }

  return { sha256: toHex(hash.digest()), size }
}

/** A cache hit is used only when its bytes still match the release checksum; corruption is dropped and fetched again. */
const verifiedCache = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  key: string
) => {
  const cached = await deps.store.get(key)
  if (!cached) return undefined
  assertDownloadable(deps, release)
  const actual = await hashCached(cached)
  const matches =
    actual.sha256 === release.sha256 &&
    (release.size === undefined || actual.size === release.size)
  if (matches) return cached

  await deps.store.delete(key)
  deps.logger.warn('dropped a corrupt catalog cache entry', {
    appId: release.appId,
    version: release.version
  })
  return undefined
}

export const downloadRelease = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  options: DownloadOptions = {}
): Promise<DownloadResult> => {
  const key = cacheKey(release)
  const cached = await verifiedCache(deps, release, key)
  if (cached) return { file: cached, sha256: release.sha256, cached: true }

  assertDownloadable(deps, release)

  return retry(
    async () => {
      const body = await requestBodyOnce(deps, release, options.signal)
      const check = verifier(deps, release, options.onProgress)
      const file = await deps.store.put(
        key,
        body.pipeThrough(check.stream),
        check.verify
      )
      deps.logger.info('downloaded', {
        appId: release.appId,
        version: release.version,
        bytes: check.received(),
        from: release.from
      })
      return { file, sha256: release.sha256, cached: false }
    },
    compact({
      retryOn: retryableDownloadFailure,
      sleep: deps.sleep,
      signal: options.signal,
      onRetry: (error: unknown, attempt: number, delayMs: number) =>
        deps.logger.warn('retrying catalog download', {
          appId: release.appId,
          version: release.version,
          attempt,
          delayMs,
          cause: error
        })
    })
  )
}
