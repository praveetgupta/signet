import type { IpcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { serveBackgroundMode } from '@desktop/main/background/serve.ts'
import type { BackgroundController } from '@desktop/main/background/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'

describe('the background-mode IPC service', () => {
  it('answers only the boolean state and coerces every non-boolean enable request to off', () => {
    const handlers = new Map<
      string,
      (event: unknown, value?: unknown) => unknown
    >()
    const ipc = {
      handle: vi.fn(
        (
          channel: string,
          listener: (event: unknown, value?: unknown) => unknown
        ) => handlers.set(channel, listener)
      )
    } as unknown as Pick<IpcMain, 'handle'>
    const background: BackgroundController = {
      isEnabled: vi.fn(() => true),
      setEnabled: vi.fn(),
      shouldHideOnClose: vi.fn(() => false),
      destroy: vi.fn()
    }

    serveBackgroundMode(ipc, background)

    expect([...handlers.keys()]).toEqual([
      BACKGROUND_MODE_GET_CHANNEL,
      BACKGROUND_MODE_SET_CHANNEL
    ])
    expect(handlers.get(BACKGROUND_MODE_GET_CHANNEL)?.({})).toBe(true)
    handlers.get(BACKGROUND_MODE_SET_CHANNEL)?.({}, true)
    expect(background.setEnabled).toHaveBeenLastCalledWith(true)
    handlers.get(BACKGROUND_MODE_SET_CHANNEL)?.({}, 'true')
    expect(background.setEnabled).toHaveBeenLastCalledWith(false)
  })
})
