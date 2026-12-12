import { describe, expect, it } from 'vitest'

import { resolveAppleDeps } from '@apple/deps.ts'
import { fetchApple } from '@apple/infrastructure/http.ts'
import type { HttpRequest } from '@signet/kernel'

const depsWith = (request: (request: HttpRequest) => Promise<never>) =>
  resolveAppleDeps({
    http: { request },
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

describe('fetchApple cancellation', () => {
  it('does not turn a pre-aborted caller signal into offline', async () => {
    let requested = false
    const deps = depsWith(async () => {
      requested = true
      return new Promise<never>(() => {})
    })
    const controller = new AbortController()
    const reason = new DOMException('stop', 'AbortError')
    controller.abort(reason)

    await expect(
      fetchApple(deps, 'https://apple.example/lookup', {
        signal: controller.signal
      })
    ).rejects.toBe(reason)
    expect(requested).toBe(false)
  })

  it('keeps an in-flight caller abort as cancellation', async () => {
    let requestSignal: AbortSignal | undefined
    const deps = depsWith(
      ({ signal }) =>
        new Promise<never>((_resolve, reject) => {
          requestSignal = signal
          signal?.addEventListener('abort', () => reject(signal.reason), {
            once: true
          })
        })
    )
    const controller = new AbortController()
    const reason = new DOMException('cancelled', 'AbortError')
    const pending = fetchApple(deps, 'https://apple.example/lookup', {
      signal: controller.signal
    })
    controller.abort(reason)

    await expect(pending).rejects.toBe(reason)
    expect(requestSignal?.aborted).toBe(true)
  })
})
