import { afterEach, describe, expect, it, vi } from 'vitest'

import { systemDetailOf } from '@desktop/preload/expose-system-info.ts'
import { forwardPorts } from '@desktop/preload/forward-port.ts'
import {
  BACKGROUND_MODE_GET_CHANNEL,
  BACKGROUND_MODE_GLOBAL,
  BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
  BACKGROUND_MODE_REVEAL_CHANNEL,
  BACKGROUND_MODE_SET_CHANNEL,
  LOGIN_AT_LOGIN_GET_CHANNEL,
  LOGIN_AT_LOGIN_SET_CHANNEL
} from '@desktop/shared/background-mode.ts'
import { FILE_REFERENCES_GLOBAL } from '@desktop/shared/file-references.ts'
import {
  ATTENTION_NOTIFICATION_CHANNEL,
  NOTIFICATIONS_GLOBAL
} from '@desktop/shared/notifications.ts'
import { RPC_PORT_CHANNEL } from '@desktop/shared/rpc-channel.ts'
import { SYSTEM_INFO_GLOBAL } from '@desktop/shared/system-info.ts'
import type { LoginAtLoginState } from '@desktop/shared/types.ts'
import { UPDATES_PORT_CHANNEL } from '@desktop/shared/updates-channel.ts'

const electron = vi.hoisted(() => ({
  ipcRenderer: {
    on: vi.fn(),
    invoke: vi.fn(async (channel: string) => {
      if (channel === 'signet:background-mode:get') return true
      if (channel === 'signet:background-mode:set') return undefined
      if (channel === 'signet:login-at-login:get') return 'approval-needed'
      if (channel === 'signet:login-at-login:set') return 'on'
      if (channel === ATTENTION_NOTIFICATION_CHANNEL) return true

      return 'file-game'
    })
  },
  contextBridge: { exposeInMainWorld: vi.fn() },
  webUtils: { getPathForFile: vi.fn(() => '/Users/me/Game.ipa') }
}))

vi.mock('electron', () => electron)

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.resetModules()
})

type PortListener = (event: { ports: MessagePort[] }) => void

describe('forwardPorts', () => {
  it('posts the ports main sends to the page, and nothing else', () => {
    const listeners = new Map<string, PortListener>()
    const ipc = {
      on: (channel: string, listener: PortListener) =>
        listeners.set(channel, listener)
    }
    const page = { postMessage: vi.fn() }
    forwardPorts(ipc, page, [RPC_PORT_CHANNEL, UPDATES_PORT_CHANNEL])

    expect([...listeners.keys()]).toEqual([
      RPC_PORT_CHANNEL,
      UPDATES_PORT_CHANNEL
    ])
    const port = {} as MessagePort
    listeners.get(UPDATES_PORT_CHANNEL)?.({ ports: [port] })
    expect(page.postMessage).toHaveBeenCalledWith(UPDATES_PORT_CHANNEL, '*', [
      port
    ])
  })
})

describe('the preload', () => {
  it('listens only for the rpc and update ports, and exposes only dropped-file ids, background mode, notifications and the OS detail', async () => {
    vi.stubGlobal('postMessage', vi.fn())
    await import('@desktop/preload/index.ts')

    expect(
      electron.ipcRenderer.on.mock.calls.map(([channel]) => channel)
    ).toEqual([RPC_PORT_CHANNEL, UPDATES_PORT_CHANNEL])
    expect(electron.contextBridge.exposeInMainWorld).toHaveBeenCalledTimes(4)
    const [fileKey, fileApi] = electron.contextBridge.exposeInMainWorld.mock
      .calls[0] as unknown as [
      string,
      Record<string, (file: unknown) => Promise<string>>
    ]
    expect(fileKey).toBe(FILE_REFERENCES_GLOBAL)
    expect(Object.keys(fileApi)).toEqual(['fileIdOf'])
    const dropped = {}
    await expect(fileApi.fileIdOf?.(dropped)).resolves.toBe('file-game')
    expect(electron.webUtils.getPathForFile).toHaveBeenCalledWith(dropped)
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      'signet:register-ipa-file',
      '/Users/me/Game.ipa'
    )

    const [backgroundKey, backgroundApi] = electron.contextBridge
      .exposeInMainWorld.mock.calls[1] as unknown as [
      string,
      {
        isEnabled(): Promise<boolean>
        setEnabled(enabled: boolean): Promise<void>
        setOpenLabel(label: string): Promise<void>
        reveal(): Promise<void>
        loginState(): Promise<LoginAtLoginState>
        setLoginEnabled(enabled: boolean): Promise<LoginAtLoginState>
      }
    ]
    expect(backgroundKey).toBe(BACKGROUND_MODE_GLOBAL)
    const [notificationsKey, notificationsApi] = electron.contextBridge
      .exposeInMainWorld.mock.calls[2] as unknown as [
      string,
      {
        showAttention(input: {
          kind: string
          title: string
          body: string
        }): Promise<boolean>
      }
    ]
    expect(notificationsKey).toBe(NOTIFICATIONS_GLOBAL)
    expect(Object.keys(notificationsApi)).toEqual(['showAttention'])
    const [systemKey, systemApi] = electron.contextBridge.exposeInMainWorld.mock
      .calls[3] as unknown as [string, { detail: string }]
    expect(systemKey).toBe(SYSTEM_INFO_GLOBAL)
    expect(Object.keys(systemApi)).toEqual(['detail'])
    expect(systemApi.detail).toBe(
      systemDetailOf({ platform: process.platform })
    )
    const attention = {
      kind: 'automatic-refresh-question',
      title: 'title',
      body: 'body'
    }
    await expect(notificationsApi.showAttention(attention)).resolves.toBe(true)
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      ATTENTION_NOTIFICATION_CHANNEL,
      attention
    )
    expect(Object.keys(backgroundApi)).toEqual([
      'isEnabled',
      'setEnabled',
      'setOpenLabel',
      'reveal',
      'loginState',
      'setLoginEnabled'
    ])
    await expect(backgroundApi.isEnabled()).resolves.toBe(true)
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      BACKGROUND_MODE_GET_CHANNEL
    )
    await backgroundApi.setEnabled(false)
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      BACKGROUND_MODE_SET_CHANNEL,
      false
    )
    await backgroundApi.setOpenLabel('Signet öffnen')
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      BACKGROUND_MODE_OPEN_LABEL_CHANNEL,
      'Signet öffnen'
    )
    await backgroundApi.reveal()
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      BACKGROUND_MODE_REVEAL_CHANNEL
    )
    await expect(backgroundApi.loginState()).resolves.toBe('approval-needed')
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      LOGIN_AT_LOGIN_GET_CHANNEL
    )
    await expect(backgroundApi.setLoginEnabled(true)).resolves.toBe('on')
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      LOGIN_AT_LOGIN_SET_CHANNEL,
      true
    )
  })
  it('registers a dropped zipped .ipa', async () => {
    vi.stubGlobal('postMessage', vi.fn())
    electron.webUtils.getPathForFile.mockReturnValueOnce('/Users/me/Game.zip')
    await import('@desktop/preload/expose-file-references.ts').then(
      ({ exposeFileReferences }) =>
        exposeFileReferences({
          contextBridge: electron.contextBridge,
          ipcRenderer: electron.ipcRenderer,
          webUtils: electron.webUtils
        })
    )
    const [, api] = electron.contextBridge.exposeInMainWorld.mock
      .calls[0] as unknown as [
      string,
      Record<string, (file: unknown) => Promise<string>>
    ]

    await expect(api.fileIdOf?.({})).resolves.toBe('file-game')
    expect(electron.ipcRenderer.invoke).toHaveBeenCalledWith(
      'signet:register-ipa-file',
      '/Users/me/Game.zip'
    )
  })

  it('does not register a dropped file that is not an app archive', async () => {
    vi.stubGlobal('postMessage', vi.fn())
    electron.webUtils.getPathForFile.mockReturnValueOnce('/Users/me/secret.rar')
    await import('@desktop/preload/expose-file-references.ts').then(
      ({ exposeFileReferences }) =>
        exposeFileReferences({
          contextBridge: electron.contextBridge,
          ipcRenderer: electron.ipcRenderer,
          webUtils: electron.webUtils
        })
    )
    const [, api] = electron.contextBridge.exposeInMainWorld.mock
      .calls[0] as unknown as [
      string,
      Record<string, (file: unknown) => Promise<string>>
    ]

    await expect(api.fileIdOf?.({})).resolves.toBe('')
    expect(electron.ipcRenderer.invoke).not.toHaveBeenCalled()
  })
})
