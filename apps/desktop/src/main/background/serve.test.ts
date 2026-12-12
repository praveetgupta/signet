import type { IpcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { serveBackgroundMode } from '@desktop/main/background/serve.ts'
import type { BackgroundController } from '@desktop/main/background/types.ts'
import type {
  LoginAtLoginState,
  LoginItemsController
} from '@desktop/main/login-items/types.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
  BACKGROUND_MODE_REVEAL_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL,
  LOGIN_AT_LOGIN_GET_CHANNEL,
  LOGIN_AT_LOGIN_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'

describe('the background-mode IPC service', () => {
  it('answers only booleans and the login-item state union', () => {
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
      setOpenLabel: vi.fn(),
      shouldHideOnClose: vi.fn(() => false),
      destroy: vi.fn()
    }
    const loginItems: LoginItemsController = {
      state: vi.fn((): LoginAtLoginState => 'approval-needed'),
      setEnabled: vi.fn((): LoginAtLoginState => 'on')
    }

    const reveal = vi.fn()
    serveBackgroundMode(ipc, background, loginItems, reveal)

    expect([...handlers.keys()]).toEqual([
      BACKGROUND_MODE_GET_CHANNEL,
      BACKGROUND_MODE_SET_CHANNEL,
      BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
      BACKGROUND_MODE_REVEAL_CHANNEL,
      LOGIN_AT_LOGIN_GET_CHANNEL,
      LOGIN_AT_LOGIN_SET_CHANNEL
    ])
    expect(handlers.get(BACKGROUND_MODE_GET_CHANNEL)?.({})).toBe(true)
    handlers.get(BACKGROUND_MODE_SET_CHANNEL)?.({}, true)
    expect(background.setEnabled).toHaveBeenLastCalledWith(true)
    handlers.get(BACKGROUND_MODE_SET_CHANNEL)?.({}, 'true')
    expect(background.setEnabled).toHaveBeenLastCalledWith(false)
    handlers.get(BACKGROUND_MODE_OPEN_LABEL_CHANNEL)?.({}, 'Ouvrir Signet')
    expect(background.setOpenLabel).toHaveBeenLastCalledWith('Ouvrir Signet')
    handlers.get(BACKGROUND_MODE_REVEAL_CHANNEL)?.({})
    expect(reveal).toHaveBeenCalledOnce()
    expect(handlers.get(LOGIN_AT_LOGIN_GET_CHANNEL)?.({})).toBe(
      'approval-needed'
    )
    expect(handlers.get(LOGIN_AT_LOGIN_SET_CHANNEL)?.({}, true)).toBe('on')
    expect(loginItems.setEnabled).toHaveBeenLastCalledWith(true)
    handlers.get(LOGIN_AT_LOGIN_SET_CHANNEL)?.({}, 'true')
    expect(loginItems.setEnabled).toHaveBeenLastCalledWith(false)
  })
})
