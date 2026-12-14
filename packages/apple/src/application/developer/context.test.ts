import { describe, expect, it, vi } from 'vitest'

import { createDeveloperContext } from '@apple/application/developer/context.ts'
import type { AnisetteService } from '@apple/application/types.ts'
import { DEFAULT_APPLE_CONFIG } from '@apple/domain/config.ts'
import type { AppId, AppleSession, Team } from '@apple/domain/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import {
  type HttpRequest,
  type HttpResponse,
  silentLogger,
  utf8Encode
} from '@signet/kernel'

const team: Team = { id: 'TEAM1', name: 'Personal Team', isFree: true }
const appId: AppId = {
  id: 'APPID1',
  identifier: 'com.example.app.TEAM1',
  name: 'Example',
  features: {}
}
const session: AppleSession = {
  appleId: 'person@example.com',
  adsid: 'adsid-1',
  idmsToken: 'idms',
  sessionKey: new Uint8Array(32),
  cookie: new Uint8Array(8),
  anisetteServer: 'test'
}

const jsonResponse = (value: unknown): HttpResponse => ({
  status: 200,
  headers: {},
  body: new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(utf8Encode(JSON.stringify(value)))
      controller.close()
    }
  })
})

describe('createDeveloperContext memory capability writes', () => {
  it('does not cancel the PATCH after it has started', async () => {
    let finish: (response: HttpResponse) => void = () => {}
    let started = false
    let aborted = false
    const http = {
      request: (request: HttpRequest) => {
        started = true
        request.signal?.addEventListener('abort', () => {
          aborted = true
        })

        return new Promise<HttpResponse>((resolve) => {
          finish = resolve
        })
      }
    }
    const deps = {
      http,
      webSocket: undefined,
      secrets: undefined,
      logger: silentLogger,
      clock: { now: () => new Date('2026-12-13T00:00:00Z') },
      sleep: async () => {},
      random: () => 0,
      randomBytes: (length: number) => new Uint8Array(length),
      config: DEFAULT_APPLE_CONFIG
    } as unknown as AppleDeps
    const anisette = {
      servers: async () => [{ name: 'test', address: 'https://ani.example' }],
      get: async () => ({
        headers: {},
        identity: { clientInfo: '<client>', userAgent: 'agent' },
        server: 'test',
        serverAddress: 'https://ani.example'
      })
    } as unknown as AnisetteService
    const tokens = {
      appToken: async () => ({
        app: DEFAULT_APPLE_CONFIG.xcode.appInfo,
        token: 'gs-token',
        expiresAt: new Date('2027-01-01T00:00:00Z')
      })
    }
    const controller = new AbortController()
    const ctx = createDeveloperContext(
      deps,
      anisette,
      tokens,
      session,
      controller.signal
    )

    const pending = ctx.enableRelationshipCapabilities(team, appId, [
      'INCREASED_MEMORY_LIMIT'
    ])
    await vi.waitFor(() => expect(started).toBe(true))
    controller.abort()

    expect(aborted).toBe(false)
    finish(jsonResponse({ data: { id: appId.id, type: 'bundleIds' } }))
    await expect(pending).resolves.toBeUndefined()
  })

  it('does not start a capability create after cancellation', async () => {
    let started = false
    const deps = {
      http: {
        request: () => {
          started = true
          return Promise.resolve(jsonResponse({ data: {} }))
        }
      },
      webSocket: undefined,
      secrets: undefined,
      logger: silentLogger,
      clock: { now: () => new Date('2026-12-13T00:00:00Z') },
      sleep: async () => {},
      random: () => 0,
      randomBytes: (length: number) => new Uint8Array(length),
      config: DEFAULT_APPLE_CONFIG
    } as unknown as AppleDeps
    const anisette = {
      servers: async () => [{ name: 'test', address: 'https://ani.example' }],
      get: async () => ({
        headers: {},
        identity: { clientInfo: '<client>', userAgent: 'agent' },
        server: 'test',
        serverAddress: 'https://ani.example'
      })
    } as unknown as AnisetteService
    const tokens = {
      appToken: async () => ({
        app: DEFAULT_APPLE_CONFIG.xcode.appInfo,
        token: 'gs-token',
        expiresAt: new Date('2027-01-01T00:00:00Z')
      })
    }
    const controller = new AbortController()
    const ctx = createDeveloperContext(
      deps,
      anisette,
      tokens,
      session,
      controller.signal
    )
    controller.abort()

    await expect(
      ctx.enableBundleIdCapability(team, appId, 'PUSH_NOTIFICATIONS')
    ).rejects.toThrow()
    expect(started).toBe(false)
  })
})
