import { describe, expect, it, vi } from 'vitest'

import type { EngineClient } from '@signet/rpc'
import { createBrowserServices } from '@ui/services/browser-services.ts'

const engineClient = () =>
  ({
    logs: { write: vi.fn() }
  }) as unknown as EngineClient

describe('createBrowserServices', () => {
  it('passes an exposed attention-notification host through to the UI services', () => {
    const notifications = { showAttention: vi.fn(async () => true) }

    const services = createBrowserServices(window, {
      logLevel: 'info',
      engine: engineClient,
      appVersion: 'test',
      notifications
    })

    expect(services.notifications).toBe(notifications)
  })

  it('leaves attention notifications absent where the host does not expose them', () => {
    const services = createBrowserServices(window, {
      logLevel: 'info',
      engine: engineClient,
      appVersion: 'test'
    })

    expect(services.notifications).toBeUndefined()
  })
})
