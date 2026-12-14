import { describe, expect, it, vi } from 'vitest'

import { hostServiceAddons } from '@desktop/renderer/host-bridges.ts'
import { BACKGROUND_MODE_GLOBAL } from '@desktop/shared/background-mode.ts'
import { FILE_REFERENCES_GLOBAL } from '@desktop/shared/file-references.ts'
import { NOTIFICATIONS_GLOBAL } from '@desktop/shared/notifications.ts'
import { SYSTEM_INFO_GLOBAL } from '@desktop/shared/system-info.ts'

describe('hostServiceAddons', () => {
  it('keeps host bridges optional and wires the ones the preload exposed', () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => true),
      setEnabled: vi.fn(async () => undefined),
      setOpenLabel: vi.fn(async () => undefined),
      reveal: vi.fn(async () => undefined),
      loginState: vi.fn(async () => 'on' as const),
      setLoginEnabled: vi.fn(async () => 'on' as const)
    }
    const notifications = { showAttention: vi.fn(async () => true) }
    const fileIdOf = vi.fn(async () => 'file-1')
    const addons = hostServiceAddons({
      [FILE_REFERENCES_GLOBAL]: { fileIdOf },
      [BACKGROUND_MODE_GLOBAL]: backgroundMode,
      [NOTIFICATIONS_GLOBAL]: notifications,
      [SYSTEM_INFO_GLOBAL]: { detail: 'Windows 10.0.26200' }
    })

    expect(addons.backgroundMode).toBe(backgroundMode)
    expect(addons.notifications).toBe(notifications)
    expect(addons.systemDetail).toBe('Windows 10.0.26200')
  })

  it('turns a dropped file into only its host-issued id', async () => {
    const fileIdOf = vi.fn(async () => 'file-1')
    const file = {} as File
    const addons = hostServiceAddons({
      [FILE_REFERENCES_GLOBAL]: { fileIdOf }
    })

    await expect(addons.droppedFileId(file)).resolves.toBe('file-1')
    expect(fileIdOf).toHaveBeenCalledWith(file)
    expect(addons.backgroundMode).toBeUndefined()
    expect(addons.notifications).toBeUndefined()
    expect(addons.systemDetail).toBeUndefined()
  })

  it('makes a file unusable when the preload is absent or refuses it', async () => {
    await expect(
      hostServiceAddons({}).droppedFileId({} as File)
    ).resolves.toBeUndefined()
    await expect(
      hostServiceAddons({
        [FILE_REFERENCES_GLOBAL]: { fileIdOf: async () => '' }
      }).droppedFileId({} as File)
    ).resolves.toBeUndefined()
  })
})
