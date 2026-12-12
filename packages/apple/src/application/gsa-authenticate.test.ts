import { describe, expect, it } from 'vitest'

import { authenticate } from '@apple/application/gsa-authenticate.ts'
import { resolveAppleDeps } from '@apple/deps.ts'
import type { AnisetteData } from '@apple/domain/types.ts'

const anisette: AnisetteData = {
  headers: {
    'X-Mme-Device-Id': 'device',
    'X-Apple-I-MD': 'md',
    'X-Apple-I-MD-M': 'mdm'
  },
  identity: { clientInfo: '<client>', userAgent: 'agent' },
  server: 'server',
  serverAddress: 'https://ani.example'
}

describe('GSA sign-in cancellation', () => {
  it('keeps an in-flight init request cancelled rather than offline', async () => {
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
    const pending = authenticate(deps, anisette, async () => anisette, {
      appleId: 'someone@example.com',
      password: 'password',
      signal: controller.signal
    })
    for (let index = 0; index < 10 && !requested; index++)
      await Promise.resolve()
    expect(requested).toBe(true)
    const reason = new DOMException('cancelled', 'AbortError')
    controller.abort(reason)

    await expect(pending).rejects.toBe(reason)
  })
})
