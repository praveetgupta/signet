import { describe, expect, it, vi } from 'vitest'

import {
  registerWindowsNotificationIdentity,
  TOAST_ACTIVATOR_CLSID,
  WINDOWS_APP_USER_MODEL_ID
} from '@desktop/main/notifications/windows-identity.ts'
import { silentLogger } from '@signet/kernel'

describe('registerWindowsNotificationIdentity', () => {
  it('registers stable app and toast identities', () => {
    const app = {
      setAppUserModelId: vi.fn(),
      setToastActivatorCLSID: vi.fn()
    }

    registerWindowsNotificationIdentity(app, silentLogger)

    expect(app.setAppUserModelId).toHaveBeenCalledWith(
      WINDOWS_APP_USER_MODEL_ID
    )
    expect(app.setToastActivatorCLSID).toHaveBeenCalledWith(
      TOAST_ACTIVATOR_CLSID
    )
  })

  it('logs one failed registration and still tries the other', () => {
    const logger = { ...silentLogger, warn: vi.fn() }
    const app = {
      setAppUserModelId: vi.fn(() => {
        throw new Error('unsupported')
      }),
      setToastActivatorCLSID: vi.fn()
    }

    expect(() => registerWindowsNotificationIdentity(app, logger)).not.toThrow()
    expect(app.setToastActivatorCLSID).toHaveBeenCalledOnce()
    expect(logger.warn).toHaveBeenCalledOnce()
  })
})
