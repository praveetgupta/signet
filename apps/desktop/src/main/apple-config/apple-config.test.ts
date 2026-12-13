import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  parseAppleConfigCache,
  readAppleConfigCache,
  writeAppleConfigCache
} from '@desktop/main/apple-config/cache.ts'
import {
  APPLE_CONFIG_BUNDLE_URL,
  APPLE_CONFIG_URL,
  APPLE_CONFIG_WORKFLOW
} from '@desktop/main/apple-config/constants.ts'
import {
  loadAppleClientConfig,
  refreshAppleClientConfig
} from '@desktop/main/apple-config/load.ts'
import { fetchSignedAppleConfig } from '@desktop/main/apple-config/remote.ts'
import type {
  AppleConfigCache,
  AppleConfigDeps
} from '@desktop/main/apple-config/types.ts'
import {
  type HttpRequest,
  type HttpResponse,
  silentLogger,
  utf8Encode
} from '@signet/kernel'

const NOW = new Date('2026-12-13T00:00:00Z').getTime()
const BUNDLE = { mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json' }

const configText = (
  version: number,
  overrides: Record<string, unknown> = {}
): string => JSON.stringify({ schemaVersion: 1, version, overrides })

const response = (text: string, status = 200): HttpResponse => ({
  status,
  headers: {},
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(utf8Encode(text))
      controller.close()
    }
  })
})

const cacheFor = (
  version: number,
  fetchedAt = NOW,
  overrides: Record<string, unknown> = {}
): AppleConfigCache => {
  const cache = parseAppleConfigCache({
    fetchedAt,
    configText: configText(version, overrides),
    bundle: BUNDLE
  })
  if (!cache) throw new Error('test cache did not parse')
  return cache
}

type RemoteBehavior = {
  readonly configText?: string
  readonly bundleText?: string
  readonly configStatus?: number
  readonly delayMs?: number
  readonly onConfigRequest?: () => Promise<void>
}

const setup = async (
  behavior: RemoteBehavior,
  options: {
    readonly verifyBundle?: ReturnType<typeof vi.fn>
    readonly startupBudgetMs?: number
    readonly now?: number
  } = {}
) => {
  const dir = await mkdtemp(join(tmpdir(), 'signet-apple-config-'))
  const requested: string[] = []
  const deps: AppleConfigDeps = {
    http: {
      request: async (request: HttpRequest) => {
        requested.push(request.url)
        if (behavior.delayMs)
          await new Promise((resolve) => setTimeout(resolve, behavior.delayMs))
        if (request.url === APPLE_CONFIG_URL) {
          await behavior.onConfigRequest?.()
          return response(
            behavior.configText ?? configText(2),
            behavior.configStatus ?? 200
          )
        }
        if (request.url === APPLE_CONFIG_BUNDLE_URL)
          return response(behavior.bundleText ?? JSON.stringify(BUNDLE))
        throw new Error(`unexpected URL ${request.url}`)
      }
    },
    cachePath: join(dir, 'apple-client-config.json'),
    tufCachePath: join(dir, 'sigstore'),
    logger: silentLogger,
    now: () => options.now ?? NOW,
    ...(options.startupBudgetMs !== undefined
      ? { startupBudgetMs: options.startupBudgetMs }
      : {}),
    verifyBundle: options.verifyBundle as never
  }

  return {
    deps,
    requested,
    cleanup: async () => rm(dir, { recursive: true, force: true })
  }
}

describe('Apple client config cache', () => {
  it('round-trips a verified cache atomically and rejects malformed state', async () => {
    const { deps, cleanup } = await setup({})
    try {
      const cache = cacheFor(7)
      await writeAppleConfigCache(deps.cachePath, cache)

      expect(await readAppleConfigCache(deps.cachePath)).toEqual(cache)
      expect(parseAppleConfigCache(null)).toBeUndefined()
      expect(
        parseAppleConfigCache({
          fetchedAt: NOW,
          configText: '{"schemaVersion":2}',
          bundle: BUNDLE
        })
      ).toBeUndefined()
    } finally {
      await cleanup()
    }
  })
})

describe('fetchSignedAppleConfig', () => {
  it('verifies the exact signed bytes against the Pages workflow identity on main', async () => {
    const verifyBundle = vi.fn(async () => ({}))
    const text = configText(3, {
      xcode: { appInfo: 'com.apple.gs.xcode.auth' }
    })
    const { deps, requested, cleanup } = await setup(
      { configText: text },
      { verifyBundle }
    )
    try {
      const remote = await fetchSignedAppleConfig(deps)

      expect(remote.config.version).toBe(3)
      expect(requested).toEqual(
        expect.arrayContaining([APPLE_CONFIG_URL, APPLE_CONFIG_BUNDLE_URL])
      )
      expect(verifyBundle).toHaveBeenCalledWith(
        BUNDLE,
        Buffer.from(text, 'utf8'),
        {
          certificateIssuer: 'https://token.actions.githubusercontent.com',
          certificateIdentityURI: APPLE_CONFIG_WORKFLOW,
          tufCachePath: deps.tufCachePath
        }
      )
    } finally {
      await cleanup()
    }
  })

  it('refuses invalid schemas and untrusted signatures', async () => {
    const { deps, cleanup } = await setup({
      configText: configText(2, { fallbackAnisetteServers: [] })
    })
    try {
      await expect(fetchSignedAppleConfig(deps)).rejects.toThrow('unknown key')
    } finally {
      await cleanup()
    }

    const verifyBundle = vi.fn(async () => {
      throw new Error('signed by someone else')
    })
    const untrusted = await setup({}, { verifyBundle })
    try {
      await expect(fetchSignedAppleConfig(untrusted.deps)).rejects.toThrow(
        'signed by someone else'
      )
    } finally {
      await untrusted.cleanup()
    }
  })
})

describe('loadAppleClientConfig', () => {
  it('uses a fresh verified cache without touching the network', async () => {
    const { deps, requested, cleanup } = await setup({})
    try {
      await writeAppleConfigCache(deps.cachePath, cacheFor(4, NOW - 1000))

      await expect(loadAppleClientConfig(deps)).resolves.toEqual({
        source: 'cache',
        version: 4,
        overrides: {}
      })
      expect(requested).toEqual([])
    } finally {
      await cleanup()
    }
  })

  it('accepts and stores a newer signed configuration', async () => {
    const verifyBundle = vi.fn(async () => ({}))
    const overrides = { xcode: { xcodeVersion: '27.1 (27B1)' } }
    const { deps, cleanup } = await setup(
      { configText: configText(5, overrides) },
      { verifyBundle }
    )
    try {
      await writeAppleConfigCache(deps.cachePath, cacheFor(4, 0))

      const result = await loadAppleClientConfig(deps)

      expect(result).toEqual({ source: 'remote', version: 5, overrides })
      expect((await readAppleConfigCache(deps.cachePath))?.config.version).toBe(
        5
      )
    } finally {
      await cleanup()
    }
  })

  it('refuses rollback and same-version mutation, keeping the verified cache', async () => {
    for (const remoteText of [configText(3), configText(4, { xcode: {} })]) {
      const verifyBundle = vi.fn(async () => ({}))
      const { deps, cleanup } = await setup(
        { configText: remoteText },
        { verifyBundle }
      )
      try {
        await writeAppleConfigCache(deps.cachePath, cacheFor(4, 0))

        await expect(loadAppleClientConfig(deps)).resolves.toEqual({
          source: 'cache',
          version: 4,
          overrides: {}
        })
        expect((await readAppleConfigCache(deps.cachePath))?.configText).toBe(
          configText(4)
        )
      } finally {
        await cleanup()
      }
    }
  })

  it('falls back to built-in defaults when no verified configuration is available', async () => {
    const { deps, cleanup } = await setup({ configStatus: 503 })
    try {
      await expect(loadAppleClientConfig(deps)).resolves.toEqual({
        source: 'default'
      })
    } finally {
      await cleanup()
    }
  })

  it('does not overwrite a newer cache written while the remote answer was in flight', async () => {
    const verifyBundle = vi.fn(async () => ({}))
    let depsForWrite: AppleConfigDeps | undefined
    const { deps, cleanup } = await setup(
      {
        configText: configText(4),
        onConfigRequest: async () => {
          if (!depsForWrite) throw new Error('missing deps')
          await writeAppleConfigCache(depsForWrite.cachePath, cacheFor(5, NOW))
        }
      },
      { verifyBundle }
    )
    depsForWrite = deps
    try {
      await writeAppleConfigCache(deps.cachePath, cacheFor(4, 0))

      await expect(refreshAppleClientConfig(deps)).resolves.toBeUndefined()
      expect((await readAppleConfigCache(deps.cachePath))?.config.version).toBe(
        5
      )
    } finally {
      await cleanup()
    }
  })

  it('refreshes a fresh cache when a running copy asks for newer configuration', async () => {
    const verifyBundle = vi.fn(async () => ({}))
    const overrides = { xcode: { xcodeVersion: '27.2 (27C2)' } }
    const { deps, requested, cleanup } = await setup(
      { configText: configText(5, overrides) },
      { verifyBundle }
    )
    try {
      await writeAppleConfigCache(deps.cachePath, cacheFor(4, NOW - 1000))

      await expect(refreshAppleClientConfig(deps)).resolves.toEqual({
        source: 'remote',
        version: 5,
        overrides
      })
      expect(requested).toEqual(
        expect.arrayContaining([APPLE_CONFIG_URL, APPLE_CONFIG_BUNDLE_URL])
      )
    } finally {
      await cleanup()
    }
  })

  it('opens within the startup budget while notifying a slow refresh when it finishes', async () => {
    const verifyBundle = vi.fn(async () => ({}))
    const { deps, cleanup } = await setup(
      { configText: configText(6), delayMs: 30 },
      { verifyBundle, startupBudgetMs: 1 }
    )
    try {
      const remoteResults: unknown[] = []
      const observing = {
        ...deps,
        onRemote: (result: unknown) => remoteResults.push(result)
      }
      await expect(loadAppleClientConfig(observing)).resolves.toEqual({
        source: 'default'
      })
      await vi.waitFor(async () => {
        expect(
          (await readAppleConfigCache(deps.cachePath))?.config.version
        ).toBe(6)
      })
      expect(remoteResults).toEqual([
        { source: 'remote', version: 6, overrides: {} }
      ])
    } finally {
      await cleanup()
    }
  })
})
