// Opens the IPAs the UI names: a picked file is read where it is; a URL is downloaded into the download store first.
// Catalog apps never get here: the install flows download and verify them themselves.
import { createHash } from 'node:crypto'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import { DEFAULT_CATALOG_CONFIG, type DownloadStore } from '@signet/catalog'
import {
  ErrorCode,
  type FileSource,
  type HttpClient,
  SignetError
} from '@signet/kernel'
import type { ResolveIpa } from '@signet/rpc'

export type IpaResolverDeps = {
  readonly http: HttpClient
  readonly store: DownloadStore
  /** Largest direct IPA download accepted; catalog downloads enforce the same limit. */
  readonly maxBytes?: number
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

const download = async (
  {
    http,
    store,
    maxBytes = DEFAULT_CATALOG_CONFIG.maxDownloadBytes
  }: IpaResolverDeps,
  url: string,
  signal: AbortSignal
): Promise<FileSource> => {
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
  // A URL comes with no checksum to check: the signer's inspection is what validates the file.
  return store.put(
    urlKey(url),
    limited(response.body, maxBytes),
    async () => {}
  )
}

export const createIpaResolver =
  (deps: IpaResolverDeps): ResolveIpa =>
  (ipa, signal) =>
    ipa.kind === 'file' ? openFile(ipa.path) : download(deps, ipa.url, signal)
