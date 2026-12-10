// Downloading a resolved release: refuse what cannot be verified, stream it into the download store while hashing,
// and keep it only when the length and SHA-256 match. Temporary network/server failures resume the hidden partial
// file with HTTP Range when the server supports it; an unverified file is never returned.

import { sha256 } from '@noble/hashes/sha2.js'

import type {
  BodyAnswer,
  DownloadOptions,
  DownloadProgress,
  DownloadResult,
  ResumeState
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

const emptyResume = (): ResumeState => ({
  hash: sha256.create(),
  received: 0
})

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

const header = (
  headers: Readonly<Record<string, string>>,
  name: string
): string | undefined =>
  Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]

const invalidRange = () =>
  new SignetError(ErrorCode.DownloadFailed, {
    message: 'the server answered an invalid byte range',
    data: { status: 206, reason: 'invalid-range' }
  })

/** Validates the one thing a resumed write may trust: `Content-Range` starts exactly where our partial ends. */
const checkContentRange = (
  value: string | undefined,
  offset: number,
  totalSize: number
): void => {
  const match = value
    ? /^bytes (\d+)-(\d+)\/(\d+)$/.exec(value.trim())
    : undefined
  if (!match) throw invalidRange()
  const [, startText, endText, totalText] = match
  const start = Number(startText)
  const end = Number(endText)
  const total = Number(totalText)
  if (
    start !== offset ||
    total !== totalSize ||
    end < start ||
    end >= total ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end)
  )
    throw invalidRange()
}

const requestBodyOnce = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  offset: number,
  signal?: AbortSignal
): Promise<BodyAnswer> => {
  const response = await deps.http.request(
    compact({
      method: 'GET' as const,
      url: release.url,
      headers: {
        'User-Agent': 'Signet',
        Accept: 'application/octet-stream',
        ...(offset > 0 ? { Range: `bytes=${offset}-` } : {})
      },
      signal
    })
  )
  if (response.status === 200) return { body: response.body, offset: 0 }
  if (response.status === 206 && release.size !== undefined) {
    try {
      checkContentRange(
        header(response.headers, 'content-range'),
        offset,
        release.size
      )
    } catch {
      await response.body.cancel().catch(() => {})
      await deps.store.deletePartial(cacheKey(release))
      return requestBodyOnce(deps, release, 0, signal)
    }
    return { body: response.body, offset }
  }
  if (response.status === 416 && offset > 0) {
    // The partial cannot match what the server now has. Drop it and use the same attempt for a full download.
    await response.body.cancel().catch(() => {})
    await deps.store.deletePartial(cacheKey(release))
    return requestBodyOnce(deps, release, 0, signal)
  }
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
    // A connection that ends cleanly early otherwise looks final; the verified file is never kept, so resume it.
    typeof received === 'number'
  )
}

/** Passes bytes through while counting and hashing them, and checks the result at the end. */
const verifier = (
  deps: CatalogDeps,
  release: ResolvedRelease,
  onProgress?: (progress: DownloadProgress) => void,
  initial: ResumeState = emptyResume()
) => {
  const hash = initial.hash
  let received = initial.received
  const stream = new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      received += chunk.byteLength
      if (received > deps.config.maxDownloadBytes)
        throw new SignetError(ErrorCode.DownloadFailed, {
          message: 'download exceeds the size limit',
          data: { size: deps.config.maxDownloadBytes, reason: 'exceeds-limit' }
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

/** Reads a hidden partial once, so its bytes are hashed before more are appended. Bad or complete bytes are settled here. */
const reusablePartial = async (
  deps: CatalogDeps,
  release: ResolvedRelease & { readonly size: number },
  key: string
): Promise<{ file?: FileSource; resume: ResumeState }> => {
  const partial = await deps.store.partial(key)
  if (!partial || partial.size === 0) {
    if (partial) await deps.store.deletePartial(key)
    return { resume: emptyResume() }
  }
  if (partial.size > release.size) {
    await deps.store.deletePartial(key)
    return { resume: emptyResume() }
  }

  const hash = sha256.create()
  let hashedBytes = 0
  const reader = partial.stream().getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hashedBytes += value.byteLength
      hash.update(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (hashedBytes !== partial.size) {
    await deps.store.deletePartial(key)
    return { resume: emptyResume() }
  }

  if (partial.size === release.size) {
    if (toHex(hash.digest()) === release.sha256) {
      return {
        file: await deps.store.completePartial(key),
        resume: emptyResume()
      }
    }
    await deps.store.deletePartial(key)
    return { resume: emptyResume() }
  }

  return { resume: { hash, received: partial.size } }
}

const dropsPartial = (error: unknown): boolean => {
  if (!(error instanceof SignetError)) return false
  if (error.code === ErrorCode.ChecksumMismatch) return true

  return (
    error.code === ErrorCode.DownloadFailed &&
    error.data?.reason === 'exceeds-limit'
  )
}

/** One download per cache key at a time; a second caller waits, then normally finds the verified cache entry. */
const downloadLocks = new Map<string, Promise<unknown>>()

const withDownloadLock = async <T>(
  key: string,
  work: () => Promise<T>
): Promise<T> => {
  const previous = downloadLocks.get(key) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(work)
  downloadLocks.set(key, next)
  try {
    return await next
  } finally {
    if (downloadLocks.get(key) === next) downloadLocks.delete(key)
  }
}

const downloadUncheckedSize = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  options: DownloadOptions
): Promise<DownloadResult> => {
  const answer = await requestBodyOnce(deps, release, 0, options.signal)
  const check = verifier(deps, release, options.onProgress)
  const file = await deps.store.put(
    cacheKey(release),
    answer.body.pipeThrough(check.stream),
    check.verify
  )

  return { file, sha256: release.sha256, cached: false }
}

const downloadResumable = async (
  deps: CatalogDeps,
  release: ResolvedRelease & { readonly size: number },
  options: DownloadOptions
): Promise<DownloadResult> => {
  const key = cacheKey(release)
  const partial = await reusablePartial(deps, release, key)
  if (partial.file) {
    deps.logger.info('completed an interrupted catalog download', {
      appId: release.appId,
      version: release.version,
      bytes: release.size,
      from: release.from
    })
    return { file: partial.file, sha256: release.sha256, cached: false }
  }

  const answer = await requestBodyOnce(
    deps,
    release,
    partial.resume.received,
    options.signal
  )
  // A 200 answers the whole file even after a Range request; only a validated 206 continues the existing hash.
  const initial =
    answer.offset === partial.resume.received && answer.offset > 0
      ? partial.resume
      : emptyResume()
  const check = verifier(deps, release, options.onProgress, initial)
  if (initial.received > 0)
    options.onProgress?.(
      compact({ received: initial.received, total: release.size })
    )

  try {
    await deps.store.putPartial(
      key,
      answer.body.pipeThrough(check.stream),
      answer.offset
    )
    await check.verify()
  } catch (error) {
    if (dropsPartial(error)) await deps.store.deletePartial(key)
    throw error
  }

  const file = await deps.store.completePartial(key)
  deps.logger.info('downloaded', {
    appId: release.appId,
    version: release.version,
    bytes: check.received(),
    from: release.from
  })
  return { file, sha256: release.sha256, cached: false }
}

export const downloadRelease = async (
  deps: CatalogDeps,
  release: ResolvedRelease,
  options: DownloadOptions = {}
): Promise<DownloadResult> => {
  const key = cacheKey(release)

  return withDownloadLock(key, async () => {
    const cached = await verifiedCache(deps, release, key)
    if (cached) return { file: cached, sha256: release.sha256, cached: true }

    assertDownloadable(deps, release)

    return retry(
      async () =>
        release.size === undefined
          ? downloadUncheckedSize(deps, release, options)
          : downloadResumable(
              deps,
              release as ResolvedRelease & { readonly size: number },
              options
            ),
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
  })
}
