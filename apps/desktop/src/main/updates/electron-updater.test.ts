import type { AppUpdater } from 'electron-updater'
import { describe, expect, it, vi } from 'vitest'

import { electronUpdaterPort } from '@desktop/main/updates/electron-updater.ts'
import { silentLogger } from '@signet/kernel'

const fakeUpdater = () =>
  ({
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowPrerelease: true,
    allowDowngrade: true,
    on: vi.fn(),
    off: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn()
  }) as unknown as AppUpdater

describe('electronUpdaterPort', () => {
  it.each([false, true])(
    'sets prerelease acceptance to %s for the installed channel',
    (allowPrerelease) => {
      const updater = fakeUpdater()

      const port = electronUpdaterPort(updater, silentLogger, allowPrerelease)

      expect(port).toBeDefined()
      expect(updater.autoDownload).toBe(false)
      expect(updater.autoInstallOnAppQuit).toBe(false)
      expect(updater.allowPrerelease).toBe(allowPrerelease)
      expect(updater.allowDowngrade).toBe(false)
    }
  )
})
