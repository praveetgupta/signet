import { describe, expect, it } from 'vitest'

import { createTwoFactorChallenge } from '@apple/application/two-factor.ts'
import { resolveAppleDeps } from '@apple/deps.ts'
import type { AppleSession } from '@apple/domain/types.ts'

const session: AppleSession = {
  appleId: 'someone@example.com',
  adsid: 'adsid',
  idmsToken: 'idms',
  sessionKey: new Uint8Array([1]),
  cookie: new Uint8Array([2]),
  anisetteServer: 'server'
}

const anisette = {
  headers: {
    'X-Mme-Device-Id': 'device',
    'X-Apple-I-MD': 'md',
    'X-Apple-I-MD-M': 'mdm'
  },
  identity: { clientInfo: '<client>', userAgent: 'agent' },
  server: 'server',
  serverAddress: 'https://ani.example'
}

describe('two-factor cancellation', () => {
  it('keeps an in-flight methods request cancelled rather than offline', async () => {
    let requested = false
    const deps = resolveAppleDeps({
      http: {
        request: async ({ signal }) => {
          requested = true
          return new Promise<never>((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(signal.reason), {
              once: true
            })
          })
        }
      },
      webSocket: () => {
        throw new Error('unused')
      },
      secrets: {
        get: async () => undefined,
        set: async () => {},
        delete: async () => {}
      },
      config: { retryAttempts: 1, timeouts: { requestMs: 60_000 } }
    })
    const controller = new AbortController()
    const challenge = await createTwoFactorChallenge(
      deps,
      async () => anisette,
      session,
      'sms',
      async () => session,
      { codeAlreadySent: true, signal: controller.signal }
    )
    const pending = challenge.methods()
    for (let index = 0; index < 10 && !requested; index++)
      await Promise.resolve()
    expect(requested).toBe(true)
    const reason = new DOMException('cancelled', 'AbortError')
    controller.abort(reason)

    await expect(pending).rejects.toBe(reason)
  })
})
