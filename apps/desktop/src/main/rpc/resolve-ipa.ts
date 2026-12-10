// Opens the IPAs the UI names: a picked file is read where it is; a URL is downloaded into the download store first.
// Direct downloads resume only when the server gave a trustworthy length and Range answer; unverified bytes stay hidden.
// Completed direct downloads are reused only for a caller-supplied SHA-256 that the cached bytes still match.
// Catalog apps never get here: the install flows download and verify them themselves.
import { createHash } from 'node:crypto'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import type {
  DirectBodyAnswer,
  DirectDownloadMetadata,
  DirectResumeState
} from '@desktop/main/rpc/types.ts'
import { DEFAULT_CATALOG_CONFIG, type DownloadStore } from '@signet/catalog'
import {
  compact,
  ErrorCode,
  type FileSource,
  type HttpClient,
  isTransientHttpStatus,
  retry,
  SignetError
} from '@signet/kernel'
import type { ResolveIpa } from '@signet/rpc'

export type IpaResolverDeps = {
  readonly http: HttpClient
  readonly store: DownloadStore
  /** Largest direct IPA download accepted; catalog downloads enforce the same limit. */
  readonly maxBytes?: number
  /** Test hook for retry backoff; production uses the kernel default. */
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

const openFile = async (path: string): Promise<FileSource> => {
  try {
    return await nodeFileSource(path)
  } catch (cause) {
    throw new SignetError(ErrorCode.InvalidBundle, {
      message: 'the picked IPA cannot be read',
      cause
    })
  }
}

/** Name for a URL whose path does not end in one. */
const FALLBACK_NAME = 'download.ipa'

/** One store entry per URL; the last path segment keeps the file's name for the UI. */
const urlKey = (url: string): string => {
  const name = new URL(url).pathname.split('/').pop() || FALLBACK_NAME

  return `urls/${createHash('sha256').update(url).digest('hex')}/${name}`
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
  initialReceived = 0
) => {
  let received = initialReceived
  const stream = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        received += chunk.byteLength
        if (received > maxBytes) throw tooLarge(maxBytes)
        hash.update(chunk)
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

/** Reuses a completed direct download only when its cached bytes still prove the caller's checksum. */
const verifiedCache = async (
  store: DownloadStore,
  key: string,
  sha256: string | undefined,
  maxBytes: number
): Promise<FileSource | undefined> => {
  if (!sha256) return undefined
  const cached = await store.get(key)
  if (!cached) return undefined
  const actual = await hashFile(cached)
  const matches =
    actual.size === cached.size &&
    actual.size <= maxBytes &&
    actual.hash.digest('hex') === sha256
  if (matches) return cached

  await store.delete(key)

  return undefined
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

  const hashed = sha256 ? await hashFile(partial) : undefined
  const hash = hashed?.hash ?? createHash('sha256')
  if (partial.size === metadata.size) {
    const matches = !sha256 || hash.digest('hex') === sha256
    if (matches) {
      const file = await store.completePartial(key)
      await store.deletePartial(metadataKey(key))

      return { metadata, received: partial.size, hash, file }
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
  deps: IpaResolverDeps,
  key: string,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  resume: DirectResumeState,
  maxBytes: number,
  signal: AbortSignal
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
    signal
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
): void => {
  if (!sha256) return
  const actual = hash.digest('hex')
  if (actual !== sha256)
    throw new SignetError(ErrorCode.ChecksumMismatch, {
      message: 'the downloaded IPA does not match its SHA-256',
      data: { expected: sha256, actual }
    })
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
  deps: IpaResolverDeps,
  key: string,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  answer: DirectBodyAnswer,
  maxBytes: number
): Promise<FileSource> => {
  await clearResume(deps.store, key)
  const hash = createHash('sha256')
  const measure = measured(answer.body, maxBytes, hash)

  return deps.store.put(key, measure.stream, async () => {
    verifyChecksum(hash, ipa.sha256)
  })
}

const downloadOnce = async (
  deps: IpaResolverDeps,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  signal: AbortSignal
): Promise<FileSource> => {
  const { store, maxBytes = DEFAULT_CATALOG_CONFIG.maxDownloadBytes } = deps
  const key = urlKey(ipa.url)
  const cached = await verifiedCache(store, key, ipa.sha256, maxBytes)
  if (cached) return cached
  const resume = await readResume(store, key, ipa.sha256, maxBytes)
  if (resume.file) return resume.file

  const answer = await requestDirect(deps, key, ipa, resume, maxBytes, signal)
  if (!answer.metadata)
    return downloadUnresumable(deps, key, ipa, answer, maxBytes)

  const resumed =
    answer.offset > 0 &&
    answer.offset === resume.received &&
    Boolean(resume.metadata)
  const hash = resumed && ipa.sha256 ? resume.hash : createHash('sha256')
  const measure = measured(
    answer.body,
    maxBytes,
    hash,
    resumed ? resume.received : 0
  )

  await writeMetadata(store, key, answer.metadata)
  try {
    await store.putPartial(key, measure.stream, answer.offset)
    const received = measure.received()
    if (received !== answer.metadata.size) {
      throw new SignetError(ErrorCode.DownloadFailed, {
        message: `incomplete IPA download: ${received} of ${answer.metadata.size} bytes`,
        data: { received, total: answer.metadata.size }
      })
    }
    verifyChecksum(hash, ipa.sha256)
  } catch (error) {
    if (dropsPartial(error)) await clearResume(store, key)
    throw error
  }

  const file = await store.completePartial(key)
  await store.deletePartial(metadataKey(key))

  return file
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
  deps: IpaResolverDeps,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  signal: AbortSignal
): Promise<FileSource> =>
  withDownloadLock(urlKey(ipa.url), () =>
    retry(() => downloadOnce(deps, ipa, signal), {
      retryOn: retryableDownloadFailure,
      signal,
      ...compact({ sleep: deps.sleep })
    })
  )

export const createIpaResolver =
  (deps: IpaResolverDeps): ResolveIpa =>
  (ipa, signal) =>
    ipa.kind === 'file' ? openFile(ipa.path) : download(deps, ipa, signal)
