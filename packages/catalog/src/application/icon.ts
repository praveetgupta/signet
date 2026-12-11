// Source app icons are remote content. They are fetched on the Engine side, bounded, identified by their bytes
// (not a server's content type), and handed to the renderer as raster data: never SVG, never markup, never a URL the
// renderer itself may follow.
import { sha256 } from '@noble/hashes/sha2.js'

import { isIconUrl } from '@catalog/domain/icon.ts'
import type { CatalogDeps } from '@catalog/types.ts'
import {
  readBody,
  toBase64,
  toHex,
  utf8Decode,
  utf8Encode
} from '@signet/kernel'

const HTTP_OK = 200

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const starts = (bytes: Uint8Array, prefix: readonly number[]): boolean =>
  prefix.every((byte, index) => bytes[index] === byte)

/** The raster type the bytes really are; anything executable or text-shaped, SVG included, is not an icon here. */
export const iconMimeType = (
  bytes: Uint8Array
): 'image/png' | 'image/jpeg' | 'image/webp' | undefined => {
  if (starts(bytes, PNG)) return 'image/png'
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (
    starts(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    starts(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])
  )
    return 'image/webp'
  return undefined
}

const MAX_ICON_DIMENSION = 2048
const MAX_ICON_PIXELS = MAX_ICON_DIMENSION * MAX_ICON_DIMENSION

type Dimensions = { readonly width: number; readonly height: number }

const u16be = (bytes: Uint8Array, at: number) =>
  ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0)
const u32be = (bytes: Uint8Array, at: number) =>
  ((bytes[at] ?? 0) << 24) |
  ((bytes[at + 1] ?? 0) << 16) |
  ((bytes[at + 2] ?? 0) << 8) |
  (bytes[at + 3] ?? 0)
const u24le = (bytes: Uint8Array, at: number) =>
  (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16)

const sizeIsSafe = (dimensions: Dimensions | undefined): boolean =>
  dimensions !== undefined &&
  dimensions.width > 0 &&
  dimensions.height > 0 &&
  dimensions.width <= MAX_ICON_DIMENSION &&
  dimensions.height <= MAX_ICON_DIMENSION &&
  dimensions.width * dimensions.height <= MAX_ICON_PIXELS

const pngDimensions = (bytes: Uint8Array): Dimensions | undefined => {
  // PNG's first chunk must be IHDR; width and height are its first eight bytes.
  if (bytes.length < 33 || u32be(bytes, 12) !== 0x49484452) return undefined

  return { width: u32be(bytes, 16), height: u32be(bytes, 20) }
}

const isStartOfFrame = (marker: number) =>
  (marker >= 0xc0 && marker <= 0xc3) ||
  (marker >= 0xc5 && marker <= 0xc7) ||
  (marker >= 0xc9 && marker <= 0xcb) ||
  (marker >= 0xcd && marker <= 0xcf)

const jpegDimensions = (bytes: Uint8Array): Dimensions | undefined => {
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return undefined
    let markerAt = offset + 1
    while (bytes[markerAt] === 0xff) markerAt += 1
    const marker = bytes[markerAt]
    if (marker === undefined || marker === 0xda) return undefined
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset = markerAt + 1
      continue
    }
    const length = u16be(bytes, markerAt + 1)
    if (length < 2 || markerAt + 1 + length > bytes.length) return undefined
    if (isStartOfFrame(marker))
      return {
        height: u16be(bytes, markerAt + 4),
        width: u16be(bytes, markerAt + 6)
      }
    offset = markerAt + 1 + length
  }
  return undefined
}

const webpDimensions = (bytes: Uint8Array): Dimensions | undefined => {
  if (bytes.length < 30) return undefined
  const chunk = String.fromCharCode(...bytes.subarray(12, 16))
  if (chunk === 'VP8X')
    return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return undefined
    const bits =
      (bytes[21] ?? 0) |
      ((bytes[22] ?? 0) << 8) |
      ((bytes[23] ?? 0) << 16) |
      ((bytes[24] ?? 0) << 24)

    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8 ') {
    if (!starts(bytes.subarray(23), [0x9d, 0x01, 0x2a])) return undefined

    return {
      width: (bytes[26] ?? 0) | (((bytes[27] ?? 0) & 0x3f) << 8),
      height: (bytes[28] ?? 0) | (((bytes[29] ?? 0) & 0x3f) << 8)
    }
  }
  return undefined
}

/** Compressed size alone is not enough: a tiny PNG can expand to a huge canvas. Dimensions fail closed. */
export const hasSafeIconDimensions = (
  bytes: Uint8Array,
  mime: 'image/png' | 'image/jpeg' | 'image/webp'
): boolean => {
  if (mime === 'image/png') return sizeIsSafe(pngDimensions(bytes))
  if (mime === 'image/jpeg') return sizeIsSafe(jpegDimensions(bytes))

  return sizeIsSafe(webpDimensions(bytes))
}

const validIcon = (
  bytes: Uint8Array
): { readonly dataUrl: string } | undefined => {
  const mime = iconMimeType(bytes)
  if (!mime || !hasSafeIconDimensions(bytes, mime)) return undefined

  return { dataUrl: `data:${mime};base64,${toBase64(bytes)}` }
}

const iconKey = (url: string): string =>
  `icons/${toHex(sha256(utf8Encode(url)))}`
const metadataKey = (key: string): string => `${key}.json`
const MAX_METADATA_BYTES = 1024

const bytesStream = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start: (controller) => {
      controller.enqueue(bytes)
      controller.close()
    }
  })

const deleteCachedIcon = async (
  deps: CatalogDeps,
  key: string
): Promise<void> => {
  await Promise.all([
    deps.store.delete(key).catch(() => {}),
    deps.store.delete(metadataKey(key)).catch(() => {})
  ])
}

/**
 * Reads the bounded cache only after validating those bytes again. An expired icon is not fresh enough to answer
 * without asking upstream, but remains a harmless decorative fallback when upstream cannot answer.
 */
const readCachedIcon = async (
  deps: CatalogDeps,
  key: string
): Promise<
  { readonly dataUrl: string; readonly fresh: boolean } | undefined
> => {
  try {
    const [metadataFile, iconFile] = await Promise.all([
      deps.store.get(metadataKey(key)),
      deps.store.get(key)
    ])
    if (
      !metadataFile ||
      !iconFile ||
      metadataFile.size === 0 ||
      metadataFile.size > MAX_METADATA_BYTES ||
      iconFile.size === 0 ||
      iconFile.size > deps.config.maxIconBytes
    )
      throw new Error('invalid icon cache entry')

    const metadata: unknown = JSON.parse(
      utf8Decode(await metadataFile.slice(0, metadataFile.size))
    )
    const fetchedAt =
      typeof metadata === 'object' &&
      metadata !== null &&
      'fetchedAt' in metadata
        ? metadata.fetchedAt
        : undefined
    if (
      typeof metadata !== 'object' ||
      metadata === null ||
      !('version' in metadata) ||
      metadata.version !== 1 ||
      typeof fetchedAt !== 'number' ||
      !Number.isSafeInteger(fetchedAt)
    )
      throw new Error('invalid icon cache metadata')

    const bytes = await iconFile.slice(0, iconFile.size)
    const valid = validIcon(bytes)
    if (!valid) throw new Error('invalid cached icon bytes')
    const age = deps.clock.now().getTime() - fetchedAt

    return {
      dataUrl: valid.dataUrl,
      fresh: age >= 0 && age < deps.config.iconCacheTtlMs
    }
  } catch {
    await deleteCachedIcon(deps, key)
    return undefined
  }
}

/** Cache persistence is an optimization; an unwritable cache must never make the icon itself unavailable. */
const writeCachedIcon = async (
  deps: CatalogDeps,
  key: string,
  bytes: Uint8Array
): Promise<void> => {
  try {
    await deps.store.put(key, bytesStream(bytes), async () => {})
    const metadata = utf8Encode(
      JSON.stringify({
        version: 1,
        fetchedAt: deps.clock.now().getTime()
      })
    )
    await deps.store.put(
      metadataKey(key),
      bytesStream(metadata),
      async () => {}
    )
  } catch (error) {
    deps.logger.debug('source app icon cache write failed', {
      cause: error instanceof Error ? error.message : String(error)
    })
  }
}

/** The network half of icon loading; `undefined` means the caller may use stale cached artwork instead. */
const fetchNetworkIcon = async (
  deps: CatalogDeps,
  url: string,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; dataUrl: string } | undefined> => {
  const timeout = AbortSignal.timeout(deps.config.iconTimeoutMs)

  try {
    const response = await deps.http.request({
      method: 'GET',
      url,
      headers: {
        Accept: 'image/png,image/jpeg,image/webp;q=0.9,*/*;q=0.1',
        'User-Agent': 'Signet'
      },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    })
    if (response.status !== HTTP_OK) {
      await response.body.cancel()
      return undefined
    }
    const bytes = await readBody(response, deps.config.maxIconBytes)
    const valid = validIcon(bytes)
    if (!valid) return undefined

    return { bytes, dataUrl: valid.dataUrl }
  } catch (error) {
    deps.logger.debug('source app icon unavailable', {
      url,
      cause: error instanceof Error ? error.message : String(error)
    })
    return undefined
  }
}

/**
 * Fetches one icon as a `data:` URL, or `undefined` when it cannot be shown safely. Icons are decorative: a missing
 * or hostile one falls back to the letter tile and never blocks browsing the source.
 */
export const fetchIcon = async (
  deps: CatalogDeps,
  url: string,
  signal?: AbortSignal
): Promise<string | undefined> => {
  if (!isIconUrl(url)) return undefined
  const key = iconKey(url)
  const cached = await readCachedIcon(deps, key)
  if (cached?.fresh) return cached.dataUrl

  const fetched = await fetchNetworkIcon(deps, url, signal)
  if (!fetched) return cached?.dataUrl
  await writeCachedIcon(deps, key, fetched.bytes)

  return fetched.dataUrl
}
