import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { sha256 } from '@noble/hashes/sha2.js'
import { describe, expect, it } from 'vitest'

import { createCatalog } from '@catalog/application/catalog.ts'
import { resolveRelease } from '@catalog/application/resolve.ts'
import { resolveCatalogDeps } from '@catalog/deps.ts'
import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import {
  manifestSchema,
  recommendedChannel,
  releaseSchema,
  supportsIos,
  urlLocationSchema
} from '@catalog/domain/manifest.ts'
import type { DownloadStore } from '@catalog/domain/ports/download-store.ts'
import {
  ALTSTORE_CLASSIC_APP_ICON_URL,
  ARMSX2_APP_ICON_URL,
  DELTA_APP_ICON_URL,
  RETROARCH_APP_ICON_URL,
  SCUMMVM_APP_ICON_URL,
  withSupplementaryArtwork,
  XENIOS_APP_ICON_URL
} from '@catalog/domain/supplementary-artwork.ts'
import type { CatalogApp } from '@catalog/domain/types.ts'
import { createMemorySourceStore } from '@catalog/infrastructure/memory-source-store.ts'
import {
  bytesFileSource,
  type Clock,
  ErrorCode,
  type FileSource,
  type HttpRequest,
  type HttpResponse,
  SignetError,
  toHex,
  utf8Encode
} from '@signet/kernel'

const respond = (
  status: number,
  body: string | Uint8Array,
  headers: Record<string, string> = {}
): HttpResponse => ({
  status,
  headers,
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(typeof body === 'string' ? utf8Encode(body) : body)
      controller.close()
    }
  })
})

const ipa = utf8Encode('PK fake ipa bytes')
const ipaSha = toHex(sha256(ipa))

const githubRelease = (asset: string, digest?: string) =>
  JSON.stringify({
    tag_name: '0.7.0',
    published_at: '2026-09-11T00:00:00Z',
    assets: [
      {
        name: asset,
        browser_download_url: `https://github.com/x/y/releases/download/0.7.0/${asset}`,
        size: ipa.byteLength,
        ...(digest ? { digest: `sha256:${digest}` } : {})
      }
    ]
  })

/** A fake HTTP client routing by URL substring. */
const fakeHttp = (routes: Record<string, () => HttpResponse>) => {
  const requested: string[] = []
  const signals: (AbortSignal | undefined)[] = []

  return {
    requested,
    signals,
    client: {
      request: async (request: HttpRequest) => {
        requested.push(request.url)
        signals.push(request.signal)
        if (request.signal?.aborted)
          throw new DOMException('cancelled', 'AbortError')
        const match = Object.entries(routes).find(([fragment]) =>
          request.url.includes(fragment)
        )

        return match ? match[1]() : respond(404, 'not found')
      }
    }
  }
}

const memoryStore = (): DownloadStore & {
  entries: Map<string, Uint8Array>
  partials: Map<string, Uint8Array>
} => {
  const entries = new Map<string, Uint8Array>()
  const partials = new Map<string, Uint8Array>()
  const readStream = async (stream: ReadableStream<Uint8Array>) => {
    const chunks: Uint8Array[] = []
    for await (const chunk of stream) chunks.push(chunk)
    const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0))
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    return bytes
  }

  return {
    entries,
    partials,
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
    partial: async (key) => {
      const bytes = partials.get(key)

      return bytes ? bytesFileSource(key, bytes) : undefined
    },
    putPartial: async (key, stream, offset) => {
      const incoming = await readStream(stream)
      const existing = offset === 0 ? undefined : partials.get(key)
      if (offset > 0 && existing?.byteLength !== offset)
        throw new Error('partial resume offset mismatch')
      const bytes = new Uint8Array(offset + incoming.byteLength)
      if (existing) bytes.set(existing, 0)
      bytes.set(incoming, offset)
      partials.set(key, bytes)
    },
    completePartial: async (key) => {
      const bytes = partials.get(key)
      if (!bytes) throw new Error('no partial download')
      partials.delete(key)
      entries.set(key, bytes)
      return bytesFileSource(key, bytes)
    },
    deletePartial: async (key) => {
      partials.delete(key)
    },
    delete: async (key) => {
      entries.delete(key)
    }
  }
}

describe('manifest', () => {
  it('the built-in manifest equals catalog/sources.json and is valid', () => {
    const file = JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../../catalog/sources.json'),
        'utf8'
      )
    )
    expect(DEFAULT_MANIFEST).toEqual(file)
    expect(manifestSchema.safeParse(file).success).toBe(true)
  })

  it('requires direct downloads to carry their reviewed version', () => {
    const location = {
      url: 'https://example.com/App.ipa',
      sha256: '0'.repeat(64)
    }

    expect(urlLocationSchema.safeParse(location).success).toBe(false)
    expect(
      urlLocationSchema.safeParse({ ...location, version: '1.2.3' }).success
    ).toBe(true)
  })

  it('pins every fixed non-nightly GitHub tag in the built-in catalog', () => {
    const unpinned = DEFAULT_MANIFEST.apps.flatMap((app) =>
      Object.entries(app.channels).flatMap(([channel, release]) =>
        release &&
        'github' in release &&
        release.github.tag &&
        release.github.tag !== 'nightly' &&
        !release.sha256
          ? [`${app.id}/${channel}`]
          : []
      )
    )

    expect(unpinned).toEqual([])
  })

  it('requires mirrors to pin exactly the primary file', () => {
    const pinned = '0'.repeat(64)
    const primary = {
      github: { repo: 'a/b', tag: 'v1', asset: 'App.ipa' },
      sha256: pinned
    }
    const mirror = {
      github: { repo: 'mirror/project', tag: 'v1', asset: 'App.ipa' },
      sha256: pinned
    }

    expect(
      releaseSchema.safeParse({ ...primary, mirrors: [mirror] }).success
    ).toBe(true)
    expect(
      releaseSchema.safeParse({
        github: { repo: 'a/b', asset: 'App.ipa' },
        mirrors: [mirror]
      }).success
    ).toBe(false)
    expect(
      releaseSchema.safeParse({
        ...primary,
        mirrors: [{ ...mirror, sha256: '1'.repeat(64) }]
      }).success
    ).toBe(false)
  })

  it('keeps supplemental artwork release-reviewed without putting it in the remote manifest', () => {
    const undecorated = DEFAULT_MANIFEST.apps.find((app) => app.id === 'code')
    expect(undecorated).not.toHaveProperty('iconUrl')
    const undecoratedAltStore = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'altstore-classic'
    )
    expect(undecoratedAltStore).not.toHaveProperty('iconUrl')
    const undecoratedRetroArch = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'retroarch'
    )
    expect(undecoratedRetroArch).not.toHaveProperty('iconUrl')
    const undecoratedScummVM = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'scummvm'
    )
    expect(undecoratedScummVM).not.toHaveProperty('iconUrl')
    const undecoratedXeniOS = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'xenios'
    )
    expect(undecoratedXeniOS).not.toHaveProperty('iconUrl')
    const undecoratedArmsx2 = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'armsx2'
    )
    expect(undecoratedArmsx2).not.toHaveProperty('iconUrl')
    const undecoratedDelta = DEFAULT_MANIFEST.apps.find(
      (app) => app.id === 'delta'
    )
    expect(undecoratedDelta).not.toHaveProperty('iconUrl')

    const code = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'code'
    )
    expect(code).not.toHaveProperty('iconUrl')
    const altstore = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'altstore-classic'
    )
    expect(altstore).toMatchObject({
      bundleId: 'com.rileytestut.AltStore',
      iconUrl: ALTSTORE_CLASSIC_APP_ICON_URL,
      tint: '#76CBB5'
    })
    const retroArch = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'retroarch'
    )
    expect(retroArch).toMatchObject({
      bundleId: 'com.libretro.RetroArchiOS11',
      iconUrl: RETROARCH_APP_ICON_URL,
      tint: '#333333'
    })
    const scummvm = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'scummvm'
    )
    expect(scummvm).toMatchObject({
      bundleId: 'org.scummvm.scummvm',
      iconUrl: SCUMMVM_APP_ICON_URL,
      tint: '#CC6600'
    })
    const xenios = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'xenios'
    )
    expect(xenios).toMatchObject({
      bundleId: 'com.xenios.jp',
      iconUrl: XENIOS_APP_ICON_URL,
      tint: '#EAB308'
    })
    const armsx2 = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'armsx2'
    )
    expect(armsx2).toMatchObject({
      bundleId: 'com.armsx2.ios',
      iconUrl: ARMSX2_APP_ICON_URL,
      tint: '#1A7BB7'
    })
    const delta = withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
      (app) => app.id === 'delta'
    )
    expect(delta).toMatchObject({
      bundleId: 'com.rileytestut.Delta',
      iconUrl: DELTA_APP_ICON_URL,
      tint: '#8B28F7'
    })
    expect(
      withSupplementaryArtwork(DEFAULT_MANIFEST.apps).find(
        (app) => app.id === 'sidestore'
      )
    ).toEqual(DEFAULT_MANIFEST.apps.find((app) => app.id === 'sidestore'))
  })

  it('keeps restricted or unclear artwork out of the catalog presentation', () => {
    const apps = withSupplementaryArtwork(DEFAULT_MANIFEST.apps)

    for (const id of ['code', 'bitwarden-authenticator', 'provenance']) {
      const app = apps.find((candidate) => candidate.id === id)
      expect(app).not.toHaveProperty('iconUrl')
      expect(app).not.toHaveProperty('tint')
    }
    expect(apps.some((app) => app.iconUrl?.includes('mzstatic.com'))).toBe(
      false
    )
  })

  it('resolves a versioned direct catalog release without asking GitHub', async () => {
    const http = fakeHttp({})
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/catalog.json' }
    })

    await expect(catalog.resolve('retroarch', 'stable')).resolves.toMatchObject(
      {
        appId: 'retroarch',
        channel: 'stable',
        version: '1.22.2',
        url: 'https://buildbot.libretro.com/stable/1.22.2/apple/ios-arm64/RetroArch.ipa',
        fileName: 'RetroArch.ipa',
        size: 461036714,
        sha256:
          '0e6bc9667a6df42563aed5c9a130386fe4f1d45191ba93935520bfeda7a4e88c',
        from: 'primary'
      }
    )
    await expect(catalog.resolve('delta', 'stable')).resolves.toMatchObject({
      appId: 'delta',
      channel: 'stable',
      version: '2.0.1',
      url: 'https://cdn.altstore.io/file/altstore/apps/delta/2_0_1.ipa',
      fileName: '2_0_1.ipa',
      size: 207_457_043,
      sha256:
        '7dd1f22e53d02176d87af9bdb189f770bdf3999e5f0c82e1858f72ef0915cf2f',
      from: 'primary'
    })
    expect(http.requested.some((url) => url.includes('api.github.com'))).toBe(
      false
    )
  })

  it('recommends a channel per iOS version and checks the minimum', () => {
    const app: CatalogApp = {
      id: 'x',
      name: 'X',
      bundleId: 'com.x',
      kind: 'sidestore',
      minimumIos: '15.0',
      channels: {
        stable: { github: { repo: 'a/b', asset: 'X.ipa' } },
        nightly: { github: { repo: 'a/b', tag: 'nightly', asset: 'X.ipa' } }
      },
      compatibility: [{ iosFrom: '26.4', channel: 'nightly' }]
    }
    expect(recommendedChannel(app, '26.3.1')).toBe('stable')
    expect(recommendedChannel(app, '26.4')).toBe('nightly')
    expect(recommendedChannel(app)).toBe('stable')
    expect(supportsIos(app, '14.8')).toBe(false)
    expect(supportsIos(app, '15.0')).toBe(true)
  })

  it('recommends LiveContainer + SideStore Nightly because its fixed stable embeds a broken SideStore', () => {
    const app = DEFAULT_MANIFEST.apps.find(
      (candidate) => candidate.id === 'livecontainer-sidestore'
    )

    expect(app).toBeDefined()
    if (!app) throw new Error('livecontainer-sidestore missing')
    expect(recommendedChannel(app, '15.0')).toBe('nightly')
    expect(recommendedChannel(app)).toBe('nightly')
  })

  it('falls back to the built-in manifest when the remote one is unavailable or invalid', async () => {
    const http = fakeHttp({
      'sources.json': () => respond(200, '{"version": 2}')
    })
    const catalog = createCatalog({ http: http.client, store: memoryStore() })
    expect(await catalog.manifest()).toEqual(DEFAULT_MANIFEST)
  })

  it('passes cancellation into the manifest read behind a channel recommendation', async () => {
    const http = fakeHttp({})
    const catalog = createCatalog({ http: http.client, store: memoryStore() })
    const controller = new AbortController()
    controller.abort()

    await expect(
      catalog.recommendedChannel('sidestore', undefined, controller.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(http.signals[0]?.aborted).toBe(true)
  })

  it('uses a remote manifest that stays inside the built-in trust boundary', async () => {
    const remote = structuredClone(DEFAULT_MANIFEST)
    const sidestore = remote.apps.find((app) => app.id === 'sidestore')
    const stable = sidestore?.channels.stable
    if (stable && 'github' in stable)
      stable.github.asset = 'SideStore-renamed.ipa'

    const http = fakeHttp({
      'sources.json': () => respond(200, JSON.stringify(remote))
    })
    const catalog = createCatalog({ http: http.client, store: memoryStore() })
    expect(await catalog.manifest()).toEqual(remote)
  })

  it.each([
    [
      'an unreviewed app',
      (remote: typeof DEFAULT_MANIFEST) => {
        const first = remote.apps[0]
        if (first)
          remote.apps.push({
            ...structuredClone(first),
            id: 'unreviewed'
          })
      }
    ],
    [
      'a different repository',
      (remote: typeof DEFAULT_MANIFEST) => {
        const stable = remote.apps.find((app) => app.id === 'sidestore')
          ?.channels.stable
        if (stable && 'github' in stable)
          stable.github.repo = 'attacker/malware'
      }
    ],
    [
      'a changed install kind',
      (remote: typeof DEFAULT_MANIFEST) => {
        const sidestore = remote.apps.find((app) => app.id === 'sidestore')
        if (sidestore) sidestore.kind = 'app'
      }
    ]
  ])(
    'falls back when the remote manifest crosses the trust boundary: %s',
    async (_name, mutate) => {
      const remote = structuredClone(DEFAULT_MANIFEST)
      mutate(remote)

      const http = fakeHttp({
        'sources.json': () => respond(200, JSON.stringify(remote))
      })
      const catalog = createCatalog({ http: http.client, store: memoryStore() })
      expect(await catalog.manifest()).toEqual(DEFAULT_MANIFEST)
    }
  )
})

describe('release resolution', () => {
  it("uses GitHub's asset digest when there is one", async () => {
    const http = fakeHttp({
      'hrydgard/ppsspp/releases/latest': () =>
        respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa', ipaSha))
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    const release = await catalog.resolve('ppsspp', 'stable')
    expect(release).toMatchObject({
      version: '0.7.0',
      fileName: 'PPSSPP-iOS-v0.7.0.ipa',
      sha256: ipaSha,
      checksumSource: 'github-api',
      from: 'primary'
    })
  })

  it('resolves an exact version by its tag, with or without a leading v (Refresh keeps the version)', async () => {
    const http = fakeHttp({
      'hrydgard/ppsspp/releases/tags/v0.6.2': () =>
        respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa', ipaSha))
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await catalog.resolve('ppsspp', 'stable', undefined, '0.6.2')

    expect(http.requested.filter((url) => url.includes('/releases/'))).toEqual([
      expect.stringContaining('/releases/tags/0.6.2'),
      expect.stringContaining('/releases/tags/v0.6.2')
    ])
  })

  it('reuses a successful resolution briefly, so planning and installing do not ask GitHub twice', async () => {
    let now = 1_000
    const clock: Clock = { now: () => new Date(now) }
    const http = fakeHttp({
      'hrydgard/ppsspp/releases/latest': () =>
        respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa', ipaSha))
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      clock,
      config: {
        manifestUrl: 'https://example.invalid/m.json',
        releaseTtlMs: 1_000
      }
    })

    await catalog.resolve('ppsspp', 'stable')
    await catalog.resolve('ppsspp', 'stable')
    expect(
      http.requested.filter((url) =>
        url.includes('hrydgard/ppsspp/releases/latest')
      )
    ).toHaveLength(1)

    now += 1_001
    await catalog.resolve('ppsspp', 'stable')
    expect(
      http.requested.filter((url) =>
        url.includes('hrydgard/ppsspp/releases/latest')
      )
    ).toHaveLength(2)
  })

  it('reuses a fresh saved release answer in a new catalog instance', async () => {
    const now = 1_000
    const clock: Clock = { now: () => new Date(now) }
    const sourceStore = createMemorySourceStore()
    const firstHttp = fakeHttp({
      'hrydgard/ppsspp/releases/latest': () =>
        respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa', ipaSha))
    })
    const first = createCatalog({
      http: firstHttp.client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await first.resolve('ppsspp', 'stable')

    const secondHttp = fakeHttp({})
    const second = createCatalog({
      http: secondHttp.client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(second.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      sha256: ipaSha
    })
    expect(
      secondHttp.requested.filter((url) => url.includes('/releases/'))
    ).toHaveLength(0)
  })

  it('uses a bounded stale release answer when GitHub is rate-limiting, never when the source is gone', async () => {
    let now = 1_000
    const clock: Clock = { now: () => new Date(now) }
    const sourceStore = createMemorySourceStore()
    const first = createCatalog({
      http: fakeHttp({
        'hrydgard/ppsspp/releases/latest': () =>
          respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa', ipaSha))
      }).client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await first.resolve('ppsspp', 'stable')
    now += 10 * 60 * 1000

    const limitedHttp = fakeHttp({
      'releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' })
    })
    const limited = createCatalog({
      http: limitedHttp.client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(limited.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      sha256: ipaSha,
      version: '0.7.0'
    })

    const gone = createCatalog({
      http: fakeHttp({}).client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(gone.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.ReleaseSourceGone
    })

    now += 24 * 60 * 60 * 1000
    const tooOld = createCatalog({
      http: limitedHttp.client,
      store: memoryStore(),
      sourceStore,
      clock,
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(tooOld.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.GithubRateLimited
    })
  })

  it('uses GitHub’s public release page when the API is rate-limited on a first run', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<p>release notes mention releases/expanded_assets/not-the-tag first</p><include-fragment src="/hrydgard/ppsspp/refs?tag_name=unrelated"><include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0-alpha">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0-alpha': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/0.7.0-alpha/PPSSPP-iOS-v0.7.0.ipa" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v0.7.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span><relative-time datetime="2026-09-15T11:10:25Z">x</relative-time></li>`
        ),
      '/releases/download/0.7.0-alpha/PPSSPP-iOS-v0.7.0.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      version: '0.7.0-alpha',
      fileName: 'PPSSPP-iOS-v0.7.0.ipa',
      size: ipa.byteLength,
      sha256: ipaSha
    })
  })

  it('uses the release page when the API answers unreadable metadata', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(200, '<html>not json</html>'),
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v0.7.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      version: '0.7.0',
      fileName: 'PPSSPP-iOS-v0.7.0.ipa',
      sha256: ipaSha
    })
  })

  it('uses the release page when the API cannot be reached', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () => {
        throw new SignetError(ErrorCode.Offline, {
          data: { host: 'api.github.com' }
        })
      },
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v0.7.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      version: '0.7.0',
      fileName: 'PPSSPP-iOS-v0.7.0.ipa',
      sha256: ipaSha
    })
  })

  it('uses the release page when the API times out, without hiding cancellation', async () => {
    let abortApi: (() => void) | undefined
    const timeoutHttp = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () => {
        abortApi?.()
        throw new DOMException('timed out', 'TimeoutError')
      },
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v0.7.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: timeoutHttp.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      version: '0.7.0',
      fileName: 'PPSSPP-iOS-v0.7.0.ipa',
      sha256: ipaSha
    })

    const controller = new AbortController()
    abortApi = () => controller.abort()
    const cancelled = createCatalog({
      http: timeoutHttp.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    const before = timeoutHttp.requested.length
    await expect(
      cancelled.resolve('ppsspp', 'stable', controller.signal)
    ).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(
      timeoutHttp.requested
        .slice(before)
        .some((url) =>
          url.includes('github.com/hrydgard/ppsspp/releases/latest')
        )
    ).toBe(false)
  })

  it('keeps cancellation during the release-page fallback as cancellation', async () => {
    const controller = new AbortController()
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/hrydgard/ppsspp/releases/latest': () => {
        controller.abort()
        throw new DOMException('cancelled', 'AbortError')
      }
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(
      catalog.resolve('ppsspp', 'stable', controller.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('turns an API timeout into catalog unavailability when the page cannot answer', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () => {
        throw new DOMException('timed out', 'TimeoutError')
      },
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(200, '<html>no assets here</html>')
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.CatalogUnavailable
    })
  })

  it('treats an app missing from the catalog as a gone source, not a network failure', async () => {
    const catalog = createCatalog({
      http: fakeHttp({}).client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.app('removed-example')).rejects.toMatchObject({
      code: ErrorCode.ReleaseSourceGone
    })
  })

  it('uses the release page for a pinned fixed-tag release whose asset predates GitHub digests', async () => {
    const http = fakeHttp({
      'api.github.com/repos/ish-app/ish/releases/tags/builds%2F494': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/ish-app/ish/releases/expanded_assets/builds%2F494': () =>
        respond(
          200,
          `<li><a href="/ish-app/ish/releases/download/builds%2F494/iSH.ipa" rel="nofollow">
            <span class="text-bold">iSH.ipa</span>
          </a></li>`
        ),
      '/releases/download/builds%2F494/iSH.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ish', 'stable')).resolves.toMatchObject({
      version: 'builds/494',
      fileName: 'iSH.ipa',
      sha256: '74b22a209340c5dc6e94975d8c07e4814ae2299dfe0b62cfa22640090d80f36c'
    })
    expect(
      http.requested.some(
        (url) => url === 'https://github.com/ish-app/ish/releases/latest'
      )
    ).toBe(false)
  })

  it('follows the canonical repository through the release page fallback', async () => {
    const http = fakeHttp({
      'api.github.com/repos/claration/feather/releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/claration/feather/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/claration/feather/releases/expanded_assets/v2.10.1">'
        ),
      'github.com/claration/feather/releases/expanded_assets/v2.10.1': () =>
        respond(
          200,
          `<li><a href="/claration/feather/releases/download/v2.10.1/Feather.ipa" rel="nofollow">
            <span class="text-bold">Feather.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/claration/feather/releases/download/v2.10.1/Feather.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('feather', 'stable')).resolves.toMatchObject({
      version: 'v2.10.1',
      fileName: 'Feather.ipa',
      size: ipa.byteLength,
      sha256: ipaSha
    })
  })

  it('follows the canonical repository for a pinned fixed-tag release', async () => {
    const remote = structuredClone(DEFAULT_MANIFEST)
    const stable = remote.apps.find((app) => app.id === 'feather')?.channels
      .stable
    if (stable && 'github' in stable) stable.github.tag = 'v2.10.1'
    const http = fakeHttp({
      'sources.json': () => respond(200, JSON.stringify(remote)),
      'api.github.com/repos/claration/feather/releases/tags/v2.10.1': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/claration/feather/releases/expanded_assets/v2.10.1': () =>
        respond(
          200,
          `<li><a href="/claration/feather/releases/download/v2.10.1/Feather.ipa" rel="nofollow">
            <span class="text-bold">Feather.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/claration/feather/releases/download/v2.10.1/Feather.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/sources.json' }
    })

    await expect(catalog.resolve('feather', 'stable')).resolves.toMatchObject({
      version: 'v2.10.1',
      fileName: 'Feather.ipa',
      size: ipa.byteLength,
      sha256: ipaSha
    })
    expect(
      http.requested.some(
        (url) => url === 'https://github.com/claration/feather/releases/latest'
      )
    ).toBe(false)
  })

  it('matches a wildcard asset through the release page when the API is unavailable', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(503, 'unavailable'),
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/v2.0">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/v2.0': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/v2.0/PPSSPP-iOS-v2.0.ipa" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v2.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        ),
      '/releases/download/v2.0/PPSSPP-iOS-v2.0.ipa': () =>
        respond(200, '', { 'content-length': String(ipa.byteLength) })
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      version: 'v2.0',
      fileName: 'PPSSPP-iOS-v2.0.ipa',
      sha256: ipaSha
    })
  })

  it('keeps the original rate-limit failure when release-page markup is unusable', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(200, '<html>no assets here</html>')
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.GithubRateLimited
    })
  })

  it('does not trust a release-page asset link carrying query ambiguity', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'github.com/hrydgard/ppsspp/releases/latest': () =>
        respond(
          200,
          '<include-fragment src="https://github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0">'
        ),
      'github.com/hrydgard/ppsspp/releases/expanded_assets/0.7.0': () =>
        respond(
          200,
          `<li><a href="/hrydgard/ppsspp/releases/download/0.7.0/PPSSPP-iOS-v0.7.0.ipa?download=1" rel="nofollow">
            <span class="text-bold">PPSSPP-iOS-v0.7.0.ipa</span>
          </a><span class="Truncate-text">sha256:${ipaSha}</span></li>`
        )
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.GithubRateLimited
    })
    expect(
      http.requested.some((url) => url.includes('/releases/download/'))
    ).toBe(false)
  })

  it('tries an exactly pinned mirror when the primary source cannot answer', async () => {
    const app: CatalogApp = {
      id: 'x',
      name: 'X',
      bundleId: 'com.example.x',
      kind: 'app',
      channels: {
        stable: {
          github: { repo: 'x/y', tag: 'v1', asset: 'X.ipa' },
          sha256: ipaSha,
          mirrors: [
            {
              github: { repo: 'mirror/project', tag: 'v1', asset: 'X.ipa' },
              sha256: ipaSha
            }
          ]
        }
      }
    }
    const http = fakeHttp({
      'api.github.com/repos/x/y/releases/tags/v1': () =>
        respond(403, '{}', { 'x-ratelimit-remaining': '0' }),
      'api.github.com/repos/mirror/project/releases/tags/v1': () =>
        respond(200, githubRelease('X.ipa', ipaSha))
    })
    const deps = resolveCatalogDeps({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(resolveRelease(deps, app, 'stable')).resolves.toMatchObject({
      from: 'mirror',
      sha256: ipaSha
    })
  })

  it('reports offline when no release source can be reached', async () => {
    const http = fakeHttp({
      'api.github.com/repos/hrydgard/ppsspp/releases/latest': () => {
        throw new SignetError(ErrorCode.Offline, {
          data: { host: 'api.github.com' }
        })
      }
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.Offline
    })
  })

  it('uses the catalog checksum for a pinned release whose asset has no GitHub digest', async () => {
    const http = fakeHttp({
      'ish-app/ish/releases/tags/builds%2F494': () =>
        respond(200, githubRelease('iSH.ipa'))
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    const release = await catalog.resolve('ish', 'stable')

    expect(release).toMatchObject({
      version: '0.7.0',
      fileName: 'iSH.ipa',
      sha256: '74b22a209340c5dc6e94975d8c07e4814ae2299dfe0b62cfa22640090d80f36c'
    })
  })

  it('resolves a versioned wildcard GitHub showcase app', async () => {
    const http = fakeHttp({
      'hrydgard/ppsspp/releases/latest': () =>
        respond(200, githubRelease('PPSSPP-iOS-v2.0.ipa', ipaSha))
    })
    const catalog = createCatalog({
      http: http.client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })

    await expect(catalog.resolve('ppsspp', 'stable')).resolves.toMatchObject({
      fileName: 'PPSSPP-iOS-v2.0.ipa',
      sha256: ipaSha
    })
  })

  it('skips sources without a checksum and reports that nothing verifiable was found', async () => {
    const catalog = createCatalog({
      http: fakeHttp({
        '/releases/latest': () =>
          respond(200, githubRelease('PPSSPP-iOS-v0.7.0.ipa'))
      }).client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(catalog.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.ChecksumMissing
    })
  })

  it('reports a source that has gone everywhere, and GitHub rate limits', async () => {
    const gone = createCatalog({
      http: fakeHttp({}).client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(
      gone.resolve('livecontainer-sidestore', 'nightly')
    ).rejects.toMatchObject({
      code: ErrorCode.ReleaseSourceGone
    })
    const limited = createCatalog({
      http: fakeHttp({
        'releases/latest': () =>
          respond(403, '{}', { 'x-ratelimit-remaining': '0' })
      }).client,
      store: memoryStore(),
      config: { manifestUrl: 'https://example.invalid/m.json' }
    })
    await expect(limited.resolve('ppsspp', 'stable')).rejects.toMatchObject({
      code: ErrorCode.GithubRateLimited
    })
  })
})

describe('downloads', () => {
  const release = {
    appId: 'sidestore',
    channel: 'stable' as const,
    version: '0.7.0',
    url: 'https://github.com/x/y/releases/download/0.7.0/SideStore.ipa',
    fileName: 'SideStore.ipa',
    size: ipa.byteLength,
    sha256: ipaSha,
    from: 'primary' as const
  }

  it('streams, verifies size and SHA-256, reports progress and caches', async () => {
    const store = memoryStore()
    const http = fakeHttp({ 'SideStore.ipa': () => respond(200, ipa) })
    const catalog = createCatalog({ http: http.client, store })
    const progress: number[] = []
    const first = await catalog.download(release, {
      onProgress: (p) => progress.push(p.received)
    })
    expect(first).toMatchObject({ sha256: ipaSha, cached: false })
    expect(progress.at(-1)).toBe(ipa.byteLength)
    const second = await catalog.download(release)
    expect(second.cached).toBe(true)
    expect(
      http.requested.filter((url) => url.endsWith('SideStore.ipa'))
    ).toHaveLength(1)
  })

  it('drops a corrupt cache entry and downloads it again instead of installing it', async () => {
    const store = memoryStore()
    const http = fakeHttp({ 'SideStore.ipa': () => respond(200, ipa) })
    const catalog = createCatalog({ http: http.client, store })
    await catalog.download(release)
    const key = [
      release.appId,
      release.channel,
      release.version,
      release.sha256,
      release.fileName
    ].join('/')
    store.entries.set(key, utf8Encode('corrupted cache bytes'))

    const again = await catalog.download(release)

    expect(again.cached).toBe(false)
    expect(store.entries.get(key)).toEqual(ipa)
    expect(
      http.requested.filter((url) => url.endsWith('SideStore.ipa'))
    ).toHaveLength(2)
    const third = await catalog.download(release)
    expect(third.cached).toBe(true)
  })

  it('refuses a file whose checksum or size does not match, and keeps nothing', async () => {
    const store = memoryStore()
    const tampered = createCatalog({
      http: fakeHttp({
        'SideStore.ipa': () => respond(200, utf8Encode('PK other bytes!!!'))
      }).client,
      store
    })
    await expect(tampered.download(release)).rejects.toMatchObject({
      code: ErrorCode.ChecksumMismatch
    })
    const truncatedHttp = fakeHttp({
      'SideStore.ipa': () => respond(200, ipa.subarray(0, 4))
    })
    const truncated = createCatalog({
      http: truncatedHttp.client,
      store,
      sleep: async () => {}
    })
    await expect(truncated.download(release)).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed
    })
    expect(
      truncatedHttp.requested.filter((url) => url.endsWith('SideStore.ipa'))
    ).toHaveLength(4)
    expect(store.entries.size).toBe(0)
  })

  it('starts an interrupted download again and keeps only the verified file', async () => {
    let attempts = 0
    const catalog = createCatalog({
      http: {
        request: async () => {
          attempts += 1
          return respond(200, attempts < 3 ? ipa.subarray(0, 5) : ipa)
        }
      },
      store: memoryStore(),
      sleep: async () => {}
    })

    await expect(catalog.download(release)).resolves.toMatchObject({
      sha256: ipaSha,
      cached: false
    })
    expect(attempts).toBe(3)
  })

  it('resumes an interrupted download with a validated range request', async () => {
    const ranges: Array<string | undefined> = []
    let requests = 0
    const store = memoryStore()
    const catalog = createCatalog({
      http: {
        request: async (request) => {
          requests += 1
          const range = request.headers?.Range
          ranges.push(range)
          if (!range) return respond(200, ipa.subarray(0, 5))
          return respond(206, ipa.subarray(5), {
            'content-range': `bytes 5-${ipa.byteLength - 1}/${ipa.byteLength}`
          })
        }
      },
      store,
      sleep: async () => {}
    })

    await expect(catalog.download(release)).resolves.toMatchObject({
      sha256: ipaSha,
      cached: false
    })
    expect(requests).toBe(2)
    expect(ranges).toEqual([undefined, 'bytes=5-'])
    expect(store.partials.size).toBe(0)
  })

  it('restarts instead of appending an invalid range answer', async () => {
    let requests = 0
    const store = memoryStore()
    const catalog = createCatalog({
      http: {
        request: async (request) => {
          requests += 1
          if (!request.headers?.Range && requests === 1)
            return respond(200, ipa.subarray(0, 5))
          if (requests === 2)
            return respond(206, ipa.subarray(5), {
              'content-range': `bytes 4-${ipa.byteLength - 1}/${ipa.byteLength}`
            })
          return respond(200, ipa)
        }
      },
      store,
      sleep: async () => {}
    })

    await expect(catalog.download(release)).resolves.toMatchObject({
      sha256: ipaSha
    })
    expect(requests).toBe(3)
    expect(store.partials.size).toBe(0)
  })

  it('promotes a complete partial left by an interrupted process without downloading again', async () => {
    const store = memoryStore()
    const key = [
      release.appId,
      release.channel,
      release.version,
      release.sha256,
      release.fileName
    ].join('/')
    store.partials.set(key, ipa)
    let requests = 0
    const catalog = createCatalog({
      http: {
        request: async () => {
          requests += 1
          return respond(200, ipa)
        }
      },
      store
    })

    await expect(catalog.download(release)).resolves.toMatchObject({
      sha256: ipaSha,
      cached: false
    })
    expect(requests).toBe(0)
    expect(store.entries.get(key)).toEqual(ipa)
    expect(store.partials.size).toBe(0)
  })

  it('runs only one download for concurrent requests for the same release', async () => {
    let requests = 0
    const catalog = createCatalog({
      http: {
        request: async () => {
          requests += 1
          await new Promise((resolve) => setTimeout(resolve, 10))
          return respond(200, ipa)
        }
      },
      store: memoryStore()
    })

    const [first, second] = await Promise.all([
      catalog.download(release),
      catalog.download(release)
    ])
    expect(first.sha256).toBe(ipaSha)
    expect(second).toMatchObject({ sha256: ipaSha, cached: true })
    expect(requests).toBe(1)
  })

  it('retries a temporary server answer or dropped connection, never a missing file', async () => {
    let serverAnswers = 0
    const temporary = createCatalog({
      http: {
        request: async () => {
          serverAnswers += 1
          if (serverAnswers === 1) return respond(503, 'busy')
          if (serverAnswers === 2)
            throw new SignetError(ErrorCode.Offline, {
              data: { host: 'github.com' }
            })
          return respond(200, ipa)
        }
      },
      store: memoryStore(),
      sleep: async () => {}
    })

    await expect(temporary.download(release)).resolves.toMatchObject({
      sha256: ipaSha
    })
    expect(serverAnswers).toBe(3)

    let missingAnswers = 0
    const missing = createCatalog({
      http: {
        request: async () => {
          missingAnswers += 1
          return respond(404, 'missing')
        }
      },
      store: memoryStore(),
      sleep: async () => {}
    })
    await expect(missing.download(release)).rejects.toMatchObject({
      code: ErrorCode.ReleaseSourceGone
    })
    expect(missingAnswers).toBe(1)
  })

  it('refuses to download a release without a known checksum (fails closed)', async () => {
    const http = fakeHttp({ 'SideStore.ipa': () => respond(200, ipa) })
    const catalog = createCatalog({ http: http.client, store: memoryStore() })
    await expect(
      catalog.download({ ...release, sha256: '' })
    ).rejects.toMatchObject({
      code: ErrorCode.ChecksumMissing
    })
    expect(http.requested).toHaveLength(0)
  })

  it('rejects manifest URL entries without a checksum', () => {
    const entry = {
      id: 'x',
      name: 'X',
      bundleId: 'com.x',
      kind: 'app',
      channels: {
        stable: { url: 'https://example.com/X.ipa', version: '1.0' }
      }
    }
    expect(
      manifestSchema.safeParse({ version: 1, apps: [entry] }).success
    ).toBe(false)
  })

  it('maps a missing download to source_gone', async () => {
    const catalog = createCatalog({
      http: fakeHttp({}).client,
      store: memoryStore()
    })
    await expect(catalog.download(release)).rejects.toMatchObject({
      code: ErrorCode.ReleaseSourceGone
    })
  })
})
