// Direct .ipa URL downloads for the desktop host: resumed only when the server gave a trustworthy length and
// Range answer, and unverified bytes always hidden. Unverified and Range state is keyed by the exact resource URL
// (its query can choose a different file); completed reuse is keyed or found by SHA-256 and always rehashed, so
// signed-link query/file-name variations can share bytes without two different resources sharing state.
// The installer turns these into ordinary download steps; the RPC resolver uses the same code for older callers.
import { createHash } from 'node:crypto'

import type {
  DirectBodyAnswer,
  DirectDownloadMetadata,
  DirectResumeSelection,
  DirectResumeState
} from '@desktop/main/adapters/types.ts'
import { DEFAULT_CATALOG_CONFIG, type DownloadStore } from '@signet/catalog'
import type {
  DirectDownloadOptions,
  DirectDownloadRequest,
  DirectDownloadResult,
  DirectDownloads
} from '@signet/installer'
import {
  compact,
  ErrorCode,
  type FileSource,
  type HttpClient,
  isTransientHttpStatus,
  retry,
  SignetError
} from '@signet/kernel'

export type DirectDownloaderDeps = {
  readonly http: HttpClient
  readonly store: DownloadStore
  /** Largest direct IPA download accepted; catalog downloads enforce the same limit. */
  readonly maxBytes?: number
  /** Test hook for retry backoff; production uses the kernel default. */
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

/** Name for a URL whose path does not end in one. */
const FALLBACK_NAME = 'download.ipa'

const digestOf = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const fileNameOf = (url: URL): string =>
  url.pathname.split('/').pop() || FALLBACK_NAME

/**
 * The exact resource a URL names, for unverified bytes and Range resume. The query is significant here: many
 * download endpoints choose the file in it. Only the fragment is left out because it is never sent to the server.
 */
const exactUrlKey = (value: string): string => {
  const url = new URL(value)
  url.hash = ''

  return `urls/${digestOf(url.href)}/${fileNameOf(url)}`
}

/** A verified file's preferred entry. The file name keeps IPA savings recognizable; aliases find other names. */
const checksumKey = (sha256: string, url: string): string =>
  `sha256/${sha256}/${fileNameOf(new URL(url))}`

/** Where a content digest remembers the cache entry that already holds those exact bytes. */
const aliasKey = (sha256: string): string => `aliases/${sha256}`

/** The entry this request writes or resumes, and the exact-URL entry an earlier unverified download may have used. */
const keysFor = (
  ipa: DirectDownloadRequest
): { readonly exact: string; readonly primary: string } => {
  const exact = exactUrlKey(ipa.url)

  return {
    exact,
    primary: ipa.sha256 ? checksumKey(ipa.sha256, ipa.url) : exact
  }
}

const metadataKey = (key: string): string => `${key}.resume.json`

const tooLarge = (maxBytes: number) =>
  new SignetError(ErrorCode.DownloadFailed, {
    message: 'IPA download is larger than allowed',
    data: { maxBytes, reason: 'exceeds-limit' }
  })

const header = (
  headers: Readonly<Record<string, string>>,
  name: string
): string | undefined =>
  Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]

const declaredSize = (
  headers: Readonly<Record<string, string>>,
  maxBytes: number
): number | undefined => {
  const raw = header(headers, 'content-length')
  if (raw === undefined) return undefined
  const size = Number(raw)
  if (!Number.isSafeInteger(size) || size < 0) return undefined
  if (size > maxBytes) throw tooLarge(maxBytes)

  return size
}

/** Counts decoded bytes and hashes them while they stream to disk. */
const measured = (
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  hash: ReturnType<typeof createHash>,
  initialReceived = 0,
  onReceived?: (received: number) => void
) => {
  let received = initialReceived
  const stream = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        received += chunk.byteLength
        if (received > maxBytes) throw tooLarge(maxBytes)
        hash.update(chunk)
        onReceived?.(received)
        controller.enqueue(chunk)
      }
    })
  )

  return { stream, received: () => received }
}

const emptyResume = (): DirectResumeState => ({
  received: 0,
  hash: createHash('sha256')
})

const byteStream = (text: string): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    }
  })

const clearResume = async (
  store: DownloadStore,
  key: string
): Promise<void> => {
  await store.deletePartial(key)
  await store.deletePartial(metadataKey(key))
}

const writeMetadata = async (
  store: DownloadStore,
  key: string,
  metadata: DirectDownloadMetadata
): Promise<void> => {
  await store.putPartial(
    metadataKey(key),
    byteStream(JSON.stringify(metadata)),
    0
  )
}

const parseMetadata = (
  text: string,
  maxBytes: number
): DirectDownloadMetadata | undefined => {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null) return undefined
    const candidate = value as Record<string, unknown>
    const size = candidate.size
    if (
      candidate.version !== 1 ||
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > maxBytes
    )
      return undefined

    return compact({
      version: 1 as const,
      size,
      etag: typeof candidate.etag === 'string' ? candidate.etag : undefined,
      lastModified:
        typeof candidate.lastModified === 'string'
          ? candidate.lastModified
          : undefined
    })
  } catch {
    return undefined
  }
}

const hashFile = async (file: FileSource) => {
  const hash = createHash('sha256')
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

  return { hash, size }
}

/** Remembers which entry holds a digest, without copying the IPA. Aliases are hints: bytes are rehashed before use. */
const writeAlias = async (
  store: DownloadStore,
  sha256: string,
  key: string
): Promise<void> => {
  try {
    await store.put(aliasKey(sha256), byteStream(key), async () => {})
  } catch {
    // Reuse still works for the exact URL when the small alias cannot be written.
  }
}

const readAlias = async (
  store: DownloadStore,
  sha256: string
): Promise<string | undefined> => {
  const key = aliasKey(sha256)
  const alias = await store.get(key)
  if (!alias || alias.size === 0 || alias.size > 4096) return undefined
  const target = new TextDecoder().decode(await alias.slice(0, alias.size))

  return /^[\x20-\x7e]+$/u.test(target) ? target : undefined
}

const dropAlias = async (
  store: DownloadStore,
  sha256: string
): Promise<void> => {
  await store.delete(aliasKey(sha256)).catch(() => {})
}

/** Reuses a completed direct download only when its cached bytes still prove the caller's checksum. */
const verifiedCache = async (
  store: DownloadStore,
  key: string,
  sha256: string | undefined,
  maxBytes: number
): Promise<{ file: FileSource; sha256: string } | undefined> => {
  if (!sha256) return undefined
  const cached = await store.get(key)
  if (!cached) return undefined
  const actual = await hashFile(cached)
  const digest = actual.hash.digest('hex')
  const matches =
    actual.size === cached.size && actual.size <= maxBytes && digest === sha256
  if (matches) return { file: cached, sha256: digest }

  await store.delete(key)

  return undefined
}

/** Finds verified bytes by this URL's preferred checksum entry, the exact URL an inspection used, or a digest alias. */
const cachedDownload = async (
  store: DownloadStore,
  keys: { readonly exact: string; readonly primary: string },
  sha256: string | undefined,
  maxBytes: number
): Promise<{ file: FileSource; sha256: string } | undefined> => {
  if (!sha256) return undefined
  const primary = await verifiedCache(store, keys.primary, sha256, maxBytes)
  if (primary) return primary

  if (keys.exact !== keys.primary) {
    const exact = await verifiedCache(store, keys.exact, sha256, maxBytes)
    if (exact) {
      await writeAlias(store, sha256, keys.exact)
      return exact
    }
  }

  const aliased = await readAlias(store, sha256)
  if (!aliased) return undefined
  if (aliased === keys.primary) {
    await dropAlias(store, sha256)
    return undefined
  }
  const hit = await verifiedCache(store, aliased, sha256, maxBytes)
  if (hit) return hit
  await dropAlias(store, sha256)

  return undefined
}

const hasResume = (state: DirectResumeState): boolean =>
  state.metadata !== undefined || state.received > 0

/** A pinned install can continue the exact URL's interrupted inspection download before starting a shared one. */
const selectResume = async (
  store: DownloadStore,
  keys: { readonly exact: string; readonly primary: string },
  sha256: string | undefined,
  maxBytes: number
): Promise<DirectResumeSelection> => {
  const resume = await readResume(store, keys.primary, sha256, maxBytes)
  if (resume.file && resume.sha256) {
    await writeAlias(store, resume.sha256, keys.primary)

    return {
      key: keys.primary,
      resume,
      cached: { file: resume.file, sha256: resume.sha256 }
    }
  }
  if (!sha256 || keys.exact === keys.primary || hasResume(resume))
    return { key: keys.primary, resume }

  const exactResume = await readResume(store, keys.exact, sha256, maxBytes)
  if (exactResume.file && exactResume.sha256) {
    await writeAlias(store, sha256, keys.exact)

    return {
      key: keys.exact,
      resume: exactResume,
      cached: { file: exactResume.file, sha256: exactResume.sha256 }
    }
  }
  if (hasResume(exactResume)) return { key: keys.exact, resume: exactResume }

  return { key: keys.primary, resume }
}

/** Reads the hidden partial and its metadata, and either reuses it safely or drops inconsistent state. */
const readResume = async (
  store: DownloadStore,
  key: string,
  sha256: string | undefined,
  maxBytes: number
): Promise<DirectResumeState> => {
  const metadataSource = await store.partial(metadataKey(key))
  const partial = await store.partial(key)
  if (!metadataSource || !partial) {
    if (metadataSource || partial) await clearResume(store, key)
    return emptyResume()
  }

  const metadata = parseMetadata(
    new TextDecoder().decode(
      await metadataSource.slice(0, metadataSource.size)
    ),
    maxBytes
  )
  if (!metadata || partial.size === 0 || partial.size > metadata.size) {
    await clearResume(store, key)
    return emptyResume()
  }

  const hashed = await hashFile(partial)
  const hash = hashed.hash
  if (partial.size === metadata.size) {
    const digest = hash.digest('hex')
    const matches = !sha256 || digest === sha256
    if (matches) {
      const file = await store.completePartial(key)
      await store.deletePartial(metadataKey(key))

      return { metadata, received: partial.size, hash, file, sha256: digest }
    }
    await clearResume(store, key)

    return emptyResume()
  }

  return { metadata, received: partial.size, hash }
}

const invalidRange = () =>
  new SignetError(ErrorCode.DownloadFailed, {
    message: 'the server answered an invalid byte range',
    data: { status: 206, reason: 'invalid-range' }
  })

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

const metadataFrom = (
  headers: Readonly<Record<string, string>>,
  maxBytes: number
): DirectDownloadMetadata | undefined => {
  const size = declaredSize(headers, maxBytes)
  if (size === undefined) return undefined

  return compact({
    version: 1 as const,
    size,
    etag: header(headers, 'etag'),
    lastModified: header(headers, 'last-modified')
  })
}

const validatorsMatch = (
  metadata: DirectDownloadMetadata,
  headers: Readonly<Record<string, string>>
): boolean => {
  const etag = header(headers, 'etag')
  if (metadata.etag && etag && metadata.etag !== etag) return false
  const lastModified = header(headers, 'last-modified')

  return !(
    !metadata.etag &&
    metadata.lastModified &&
    lastModified &&
    metadata.lastModified !== lastModified
  )
}

/** Requests either the whole IPA or the exact missing tail. A bad/changed range answer falls back to a full download. */
const requestDirect = async (
  deps: DirectDownloaderDeps,
  key: string,
  ipa: DirectDownloadRequest,
  resume: DirectResumeState,
  maxBytes: number,
  signal: AbortSignal | undefined
): Promise<DirectBodyAnswer> => {
  const offset = resume.received
  const rangeValidator = resume.metadata
    ? (resume.metadata.etag ?? resume.metadata.lastModified)
    : undefined
  const response = await deps.http.request({
    method: 'GET',
    url: ipa.url,
    headers: compact({
      ...(offset > 0 ? { Range: `bytes=${offset}-` } : {}),
      ...(offset > 0 && rangeValidator ? { 'If-Range': rangeValidator } : {})
    }),
    ...compact({ signal })
  })

  if (response.status === 200) {
    return {
      body: response.body,
      offset: 0,
      metadata: metadataFrom(response.headers, maxBytes)
    }
  }

  if (response.status === 206 && offset > 0 && resume.metadata) {
    try {
      checkContentRange(
        header(response.headers, 'content-range'),
        offset,
        resume.metadata.size
      )
      if (!validatorsMatch(resume.metadata, response.headers))
        throw invalidRange()
    } catch {
      await response.body.cancel().catch(() => {})
      await clearResume(deps.store, key)
      return requestDirect(deps, key, ipa, emptyResume(), maxBytes, signal)
    }

    return { body: response.body, offset, metadata: resume.metadata }
  }

  if (response.status === 416 && offset > 0) {
    await response.body.cancel().catch(() => {})
    await clearResume(deps.store, key)
    return requestDirect(deps, key, ipa, emptyResume(), maxBytes, signal)
  }

  await response.body.cancel().catch(() => {})
  throw new SignetError(ErrorCode.DownloadFailed, {
    message: 'IPA download failed',
    data: { status: response.status }
  })
}

const verifyChecksum = (
  hash: ReturnType<typeof createHash>,
  sha256: string | undefined
): string => {
  const actual = hash.digest('hex')
  if (sha256 && actual !== sha256)
    throw new SignetError(ErrorCode.ChecksumMismatch, {
      message: 'the downloaded IPA does not match its SHA-256',
      data: { expected: sha256, actual }
    })

  return actual
}

const dropsPartial = (error: unknown): boolean => {
  if (!(error instanceof SignetError)) return false
  if (error.code === ErrorCode.ChecksumMismatch) return true

  return (
    error.code === ErrorCode.DownloadFailed &&
    error.data?.reason === 'exceeds-limit'
  )
}

/** Servers without a length cannot prove where a clean EOF happened, so those downloads stay atomic from byte zero. */
const downloadUnresumable = async (
  deps: DirectDownloaderDeps,
  key: string,
  ipa: DirectDownloadRequest,
  answer: DirectBodyAnswer,
  maxBytes: number,
  options: DirectDownloadOptions
): Promise<DirectDownloadResult> => {
  await clearResume(deps.store, key)
  const hash = createHash('sha256')
  const measure = measured(answer.body, maxBytes, hash, 0, (received) =>
    options.onProgress?.({ received })
  )

  let digest: string | undefined
  const file = await deps.store.put(key, measure.stream, async () => {
    digest = verifyChecksum(hash, ipa.sha256)
  })
  if (!digest) throw new SignetError(ErrorCode.Unexpected, {})
  await writeAlias(deps.store, digest, key)

  return { file, sha256: digest, cached: false }
}

const downloadOnce = async (
  deps: DirectDownloaderDeps,
  ipa: DirectDownloadRequest,
  options: DirectDownloadOptions
): Promise<DirectDownloadResult> => {
  const { store, maxBytes = DEFAULT_CATALOG_CONFIG.maxDownloadBytes } = deps
  const keys = keysFor(ipa)
  const cached = await cachedDownload(store, keys, ipa.sha256, maxBytes)
  if (cached) return { ...cached, cached: true }
  const selected = await selectResume(store, keys, ipa.sha256, maxBytes)
  if (selected.cached) return { ...selected.cached, cached: true }
  const { key, resume } = selected

  const answer = await requestDirect(
    deps,
    key,
    ipa,
    resume,
    maxBytes,
    options.signal
  )
  if (!answer.metadata)
    return downloadUnresumable(deps, key, ipa, answer, maxBytes, options)

  const total = answer.metadata.size
  const resumed =
    answer.offset > 0 &&
    answer.offset === resume.received &&
    Boolean(resume.metadata)
  const hash = resumed ? resume.hash : createHash('sha256')
  if (resumed)
    options.onProgress?.({
      received: resume.received,
      total
    })
  const measure = measured(
    answer.body,
    maxBytes,
    hash,
    resumed ? resume.received : 0,
    (received) => options.onProgress?.({ received, total })
  )

  await writeMetadata(store, key, answer.metadata)
  let digest: string | undefined
  try {
    await store.putPartial(key, measure.stream, answer.offset)
    const received = measure.received()
    if (received !== total) {
      throw new SignetError(ErrorCode.DownloadFailed, {
        message: `incomplete IPA download: ${received} of ${total} bytes`,
        data: { received, total }
      })
    }
    digest = verifyChecksum(hash, ipa.sha256)
  } catch (error) {
    if (dropsPartial(error)) await clearResume(store, key)
    throw error
  }

  const file = await store.completePartial(key)
  await store.deletePartial(metadataKey(key))
  if (!digest) throw new SignetError(ErrorCode.Unexpected, {})
  await writeAlias(store, digest, key)

  return { file, sha256: digest, cached: false }
}

const retryableDownloadFailure = (error: unknown): boolean => {
  if (!(error instanceof SignetError)) return false
  if (error.code === ErrorCode.Offline) return true
  if (error.code !== ErrorCode.DownloadFailed) return false

  const { status, received } = error.data ?? {}

  return (
    (typeof status === 'number' && isTransientHttpStatus(status)) ||
    typeof received === 'number'
  )
}

/** One download per URL at a time in this process; the second caller can continue or reuse what the first finished. */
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

const download = async (
  deps: DirectDownloaderDeps,
  ipa: DirectDownloadRequest,
  options: DirectDownloadOptions
): Promise<DirectDownloadResult> =>
  withDownloadLock(keysFor(ipa).primary, () =>
    retry(() => downloadOnce(deps, ipa, options), {
      retryOn: retryableDownloadFailure,
      ...compact({ signal: options.signal, sleep: deps.sleep })
    })
  )

export const createDirectDownloader = (
  deps: DirectDownloaderDeps
): DirectDownloads => ({
  download: (ipa, options = {}) => download(deps, ipa, options)
})
