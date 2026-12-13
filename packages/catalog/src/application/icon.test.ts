import { describe, expect, it } from 'vitest'

import { createCatalog } from '@catalog/application/catalog.ts'
import {
  hasSafeIconDimensions,
  iconMimeType
} from '@catalog/application/icon.ts'
import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import type { DownloadStore } from '@catalog/domain/ports/download-store.ts'
import { RETROARCH_APP_ICON_URL } from '@catalog/domain/supplementary-artwork.ts'
import type {
  Clock,
  FileSource,
  HttpRequest,
  HttpResponse
} from '@signet/kernel'
import {
  bytesFileSource,
  fromBase64,
  toBase64,
  utf8Encode
} from '@signet/kernel'

const PNG_BYTES = fromBase64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNsaGj4DwAFhAJ/2e5MiAAAAABJRU5ErkJggg=='
)
const UPDATED_PNG_BYTES = fromBase64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg=='
)
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1
])
const JPEG_HEADER_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xc0, 0, 0x11, 8, 0, 1, 0, 1, 3, 1, 0x11, 0, 2, 0x11, 1, 3,
  0x11, 1
])
const WEBP_HEADER_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 60, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
  0x20, 48, 0, 0, 0, 0xd0, 1, 0, 0x9d, 1, 42, 1, 0, 1, 0
])
const KNOWN_ICON_URL =
  DEFAULT_MANIFEST.apps.find((app) => app.iconUrl)?.iconUrl ?? ''
const UNKNOWN_ICON_URL = 'https://cdn.example.com/icon.png'

const respond = (status: number, body: Uint8Array): HttpResponse => ({
  status,
  headers: {},
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(body)
      controller.close()
    }
  })
})

const store = {
  get: async () => undefined,
  put: async () => {
    throw new Error('unused')
  },
  partial: async () => undefined,
  putPartial: async () => {},
  completePartial: async () => {
    throw new Error('unused')
  },
  deletePartial: async () => {},
  delete: async () => {}
} satisfies DownloadStore

const readStream = async (
  stream: ReadableStream<Uint8Array>
): Promise<Uint8Array> => {
  const chunks: Uint8Array[] = []
  for await (const chunk of stream) chunks.push(chunk)
  const bytes = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }

  return bytes
}

const memoryStore = (): DownloadStore & {
  entries: Map<string, Uint8Array>
} => {
  const entries = new Map<string, Uint8Array>()

  return {
    entries,
    get: async (key) => {
      const bytes = entries.get(key)

      return bytes ? bytesFileSource(key, bytes) : undefined
    },
    put: async (key, stream, verify): Promise<FileSource> => {
      const bytes = await readStream(stream)
      await verify()
      entries.set(key, bytes)

      return bytesFileSource(key, bytes)
    },
    partial: async () => undefined,
    putPartial: async () => {},
    completePartial: async () => {
      throw new Error('unused')
    },
    deletePartial: async () => {},
    delete: async (key) => {
      entries.delete(key)
    }
  }
}

const catalogFor = (
  answer: (request: HttpRequest) => Promise<HttpResponse> | HttpResponse,
  config = {},
  downloadStore: DownloadStore = store,
  clock?: Clock
) => {
  const requested: string[] = []

  return {
    requested,
    catalog: createCatalog({
      http: {
        request: async (request) => {
          requested.push(request.url)
          return answer(request)
        }
      },
      store: downloadStore,
      ...(clock ? { clock } : {}),
      config
    })
  }
}

describe('source app icons', () => {
  it('identifies only raster image bytes', () => {
    expect(iconMimeType(PNG_BYTES)).toBe('image/png')
    expect(iconMimeType(JPEG_BYTES)).toBe('image/jpeg')
    expect(iconMimeType(WEBP_BYTES)).toBe('image/webp')
    expect(iconMimeType(utf8Encode('<svg xmlns="x"></svg>'))).toBeUndefined()
    expect(iconMimeType(utf8Encode('<script>x</script>'))).toBeUndefined()
  })

  it('reads dimensions of JPEG and WebP artwork before accepting it', () => {
    expect(hasSafeIconDimensions(JPEG_HEADER_BYTES, 'image/jpeg')).toBe(true)
    expect(hasSafeIconDimensions(WEBP_HEADER_BYTES, 'image/webp')).toBe(true)

    const hugeJpeg = JPEG_HEADER_BYTES.slice()
    hugeJpeg[9] = 0x10
    hugeJpeg[10] = 0
    hugeJpeg[7] = 0x10
    hugeJpeg[8] = 0
    const hugeWebp = WEBP_HEADER_BYTES.slice()
    hugeWebp[26] = 0
    hugeWebp[27] = 0x10
    hugeWebp[28] = 0
    hugeWebp[29] = 0x10

    expect(hasSafeIconDimensions(hugeJpeg, 'image/jpeg')).toBe(false)
    expect(hasSafeIconDimensions(hugeWebp, 'image/webp')).toBe(false)
  })

  it('refuses artwork whose tiny compressed bytes expand to an oversized canvas', () => {
    const huge = PNG_BYTES.slice()
    new DataView(huge.buffer).setUint32(16, 4096, false)
    new DataView(huge.buffer).setUint32(20, 4096, false)

    expect(hasSafeIconDimensions(PNG_BYTES, 'image/png')).toBe(true)
    expect(hasSafeIconDimensions(huge, 'image/png')).toBe(false)
  })

  it('fetches a manifest-known PNG through the Engine and returns it as a data URL', async () => {
    const { catalog, requested } = catalogFor(() => respond(200, PNG_BYTES))

    await expect(catalog.icon(KNOWN_ICON_URL)).resolves.toBe(
      `data:image/png;base64,${toBase64(PNG_BYTES)}`
    )
    expect(requested.at(-1)).toBe(KNOWN_ICON_URL)
  })

  it('accepts release-reviewed supplemental catalog artwork', async () => {
    const { catalog, requested } = catalogFor(() =>
      respond(200, JPEG_HEADER_BYTES)
    )

    await expect(catalog.icon(RETROARCH_APP_ICON_URL)).resolves.toBe(
      `data:image/jpeg;base64,${toBase64(JPEG_HEADER_BYTES)}`
    )
    expect(requested.at(-1)).toBe(RETROARCH_APP_ICON_URL)
  })

  it('accepts an icon carried by a fetched AltStore source app', async () => {
    const sourceIconUrl = 'https://cdn.example.com/source-icon.png'
    const source = JSON.stringify({
      name: 'Community',
      apps: [
        {
          name: 'Source App',
          bundleIdentifier: 'com.example.source',
          iconURL: sourceIconUrl,
          version: '1.0',
          downloadURL: 'https://example.com/Source.ipa'
        }
      ]
    })
    const { catalog, requested } = catalogFor((request) => {
      if (request.url === 'https://apps.sidestore.io')
        return respond(200, utf8Encode(source))

      return respond(200, PNG_BYTES)
    })

    await expect(catalog.icon(sourceIconUrl)).resolves.toBe(
      `data:image/png;base64,${toBase64(PNG_BYTES)}`
    )
    expect(requested).toContain('https://apps.sidestore.io')
    expect(requested.at(-1)).toBe(sourceIconUrl)
  })

  it('does not fetch an icon URL no catalog app or source app carries', async () => {
    const { catalog, requested } = catalogFor(() => respond(200, PNG_BYTES))

    await expect(catalog.icon(UNKNOWN_ICON_URL)).resolves.toBeUndefined()
    expect(requested).not.toContain(UNKNOWN_ICON_URL)
  })

  it('falls back without throwing for unsafe links, missing files, non-images and oversized answers', async () => {
    const { catalog, requested } = catalogFor(() => respond(200, PNG_BYTES), {
      maxIconBytes: PNG_BYTES.byteLength - 1
    })

    await expect(
      catalog.icon('http://cdn.example.com/icon.png')
    ).resolves.toBeUndefined()
    await expect(
      catalog.icon('https://user:secret@cdn.example.com/icon.png')
    ).resolves.toBeUndefined()
    await expect(
      catalog.icon('https://192.168.1.1/icon.png')
    ).resolves.toBeUndefined()
    await expect(
      catalog.icon('https://localhost/icon.png')
    ).resolves.toBeUndefined()
    expect(requested).toEqual([])

    await expect(catalog.icon(KNOWN_ICON_URL)).resolves.toBeUndefined()

    const missing = catalogFor(() => respond(404, PNG_BYTES))
    await expect(missing.catalog.icon(KNOWN_ICON_URL)).resolves.toBeUndefined()

    const svg = catalogFor(() =>
      respond(200, utf8Encode('<svg xmlns="x"></svg>'))
    )
    await expect(svg.catalog.icon(KNOWN_ICON_URL)).resolves.toBeUndefined()
  })

  it('reuses validated artwork across restarts without asking the network again', async () => {
    const cache = memoryStore()
    const now = Date.parse('2026-12-11T00:00:00.000Z')
    const clock: Clock = { now: () => new Date(now) }
    const first = catalogFor(() => respond(200, PNG_BYTES), {}, cache, clock)
    const expected = `data:image/png;base64,${toBase64(PNG_BYTES)}`

    await expect(first.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(expected)
    expect(
      first.requested.filter((url) => url === KNOWN_ICON_URL)
    ).toHaveLength(1)

    const offline = catalogFor(
      () => {
        throw new Error('offline')
      },
      {},
      cache,
      clock
    )
    await expect(offline.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(expected)
    expect(
      offline.requested.filter((url) => url === KNOWN_ICON_URL)
    ).toHaveLength(0)
  })

  it('revalidates expired artwork and keeps stale artwork only as an offline fallback', async () => {
    const cache = memoryStore()
    let now = Date.parse('2026-12-11T00:00:00.000Z')
    const clock: Clock = { now: () => new Date(now) }
    const first = catalogFor(() => respond(200, PNG_BYTES), {}, cache, clock)
    const original = `data:image/png;base64,${toBase64(PNG_BYTES)}`
    await expect(first.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(original)

    now += 8 * 24 * 60 * 60 * 1000
    const offline = catalogFor(
      () => {
        throw new Error('offline')
      },
      {},
      cache,
      clock
    )
    await expect(offline.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(original)
    expect(
      offline.requested.filter((url) => url === KNOWN_ICON_URL)
    ).toHaveLength(1)

    const updated = catalogFor(
      () => respond(200, UPDATED_PNG_BYTES),
      {},
      cache,
      clock
    )
    await expect(updated.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(
      `data:image/png;base64,${toBase64(UPDATED_PNG_BYTES)}`
    )
    expect(
      updated.requested.filter((url) => url === KNOWN_ICON_URL)
    ).toHaveLength(1)
  })

  it('discards cached artwork whose bytes no longer validate and fetches it again', async () => {
    const cache = memoryStore()
    const first = catalogFor(() => respond(200, PNG_BYTES), {}, cache)
    const expected = `data:image/png;base64,${toBase64(PNG_BYTES)}`
    await expect(first.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(expected)

    for (const [key, bytes] of cache.entries) {
      if (!key.endsWith('.json'))
        cache.entries.set(key, utf8Encode('<svg xmlns="x"></svg>'))
      else if (!bytes.length) throw new Error('missing metadata')
    }

    const second = catalogFor(() => respond(200, PNG_BYTES), {}, cache)
    await expect(second.catalog.icon(KNOWN_ICON_URL)).resolves.toBe(expected)
    expect(
      second.requested.filter((url) => url === KNOWN_ICON_URL)
    ).toHaveLength(1)
  })
})
