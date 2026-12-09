// Opens the IPAs the UI names: a picked file is read where it is; a URL is downloaded into the download store first.
// Catalog apps never get here: the install flows download and verify them themselves.
import { createHash } from 'node:crypto'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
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

const tooLarge = (maxBytes: number) =>
  new SignetError(ErrorCode.DownloadFailed, {
    message: 'IPA download is larger than allowed',
    data: { maxBytes }
  })

/** Counts decoded bytes while they stream to disk; a server cannot fill the disk by sending an endless body. */
const limited = (
  body: ReadableStream<Uint8Array>,
  maxBytes: number
): ReadableStream<Uint8Array> => {
  let received = 0

  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        received += chunk.byteLength
        if (received > maxBytes) throw tooLarge(maxBytes)
        controller.enqueue(chunk)
      }
    })
  )
}

/** Updates a SHA-256 as the verified bytes stream to disk. */
const hashed = (
  body: ReadableStream<Uint8Array>,
  hash: ReturnType<typeof createHash>
): ReadableStream<Uint8Array> =>
  body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (chunk, controller) => {
        hash.update(chunk)
        controller.enqueue(chunk)
      }
    })
  )

const downloadOnce = async (
  {
    http,
    store,
    maxBytes = DEFAULT_CATALOG_CONFIG.maxDownloadBytes
  }: IpaResolverDeps,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  signal: AbortSignal
): Promise<FileSource> => {
  const { url, sha256 } = ipa
  const response = await http.request({ method: 'GET', url, signal })
  if (response.status < 200 || response.status >= 300) {
    await response.body.cancel()
    throw new SignetError(ErrorCode.DownloadFailed, {
      message: 'IPA download failed',
      data: { status: response.status }
    })
  }
  const declared = Number(response.headers['content-length'])
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body.cancel()
    throw tooLarge(maxBytes)
  }
  const hash = createHash('sha256')

  return store.put(
    urlKey(url),
    hashed(limited(response.body, maxBytes), hash),
    async () => {
      if (!sha256) return
      const actual = hash.digest('hex')
      if (actual !== sha256)
        throw new SignetError(ErrorCode.ChecksumMismatch, {
          message: 'the downloaded IPA does not match its SHA-256',
          data: { expected: sha256, actual }
        })
    }
  )
}

const retryableDownloadFailure = (error: unknown): boolean => {
  if (!(error instanceof SignetError)) return false
  if (error.code === ErrorCode.Offline) return true
  if (error.code !== ErrorCode.DownloadFailed) return false

  const status = error.data?.status

  return typeof status === 'number' && isTransientHttpStatus(status)
}

const download = async (
  deps: IpaResolverDeps,
  ipa: Extract<Parameters<ResolveIpa>[0], { kind: 'url' }>,
  signal: AbortSignal
): Promise<FileSource> =>
  retry(() => downloadOnce(deps, ipa, signal), {
    retryOn: retryableDownloadFailure,
    signal,
    ...compact({ sleep: deps.sleep })
  })

export const createIpaResolver =
  (deps: IpaResolverDeps): ResolveIpa =>
  (ipa, signal) =>
    ipa.kind === 'file' ? openFile(ipa.path) : download(deps, ipa, signal)
