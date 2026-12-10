import { describe, expect, it, vi } from 'vitest'

import {
  createLoginItemsController,
  HIDDEN_LAUNCH_ARGUMENT,
  shouldLaunchHidden
} from '@desktop/main/login-items/controller.ts'
import type {
  LoginItemsApp,
  LoginItemsControllerDeps
} from '@desktop/main/login-items/types.ts'
import type { Logger } from '@signet/kernel'

type Settings = ReturnType<LoginItemsApp['getLoginItemSettings']>

const settings = (overrides: Partial<Settings> = {}): Settings => ({
  openAtLogin: false,
  wasOpenedAtLogin: false,
  status: 'not-registered',
  executableWillLaunchAtLogin: false,
  launchItems: [],
  ...overrides
})

const setup = ({
  platform = 'win32',
  initial = settings(),
  failWrite = false,
  ignoreWrite = false
}: {
  platform?: NodeJS.Platform
  initial?: Settings
  failWrite?: boolean
  ignoreWrite?: boolean
} = {}) => {
  let current = initial
  const writes: unknown[] = []
  const app = {
    getLoginItemSettings: vi.fn(() => current),
    setLoginItemSettings: vi.fn((next: { openAtLogin?: boolean }) => {
      if (failWrite) throw new Error('login items unavailable')
      writes.push(next)
      if (ignoreWrite) return
      current = settings({
        ...current,
        openAtLogin: next.openAtLogin === true,
        status: next.openAtLogin === true ? 'enabled' : 'not-registered',
        launchItems:
          next.openAtLogin === true
            ? [
                {
                  name: 'Signet',
                  path: '/apps/Signet.exe',
                  args: [HIDDEN_LAUNCH_ARGUMENT],
                  scope: 'user',
                  enabled: true
                }
              ]
            : []
      })
    })
  } as LoginItemsApp
  const deps: LoginItemsControllerDeps = {
    platform,
    app,
    executablePath: '/apps/Signet.exe',
    logger: {
      warn: vi.fn(),
      error: vi.fn()
    } as unknown as Logger
  }
  const controller = createLoginItemsController(deps)

  return { controller, app, writes }
}

describe('the login-items controller', () => {
  it('is unavailable on Linux without touching the operating system', () => {
    const { controller, app } = setup({ platform: 'linux' })

    expect(controller.state()).toBe('unavailable')
    expect(controller.setEnabled(true)).toBe('unavailable')
    expect(app.setLoginItemSettings).not.toHaveBeenCalled()
  })

  it('registers only Signet’s executable with the fixed hidden-launch argument on Windows', () => {
    const { controller, writes } = setup()

    expect(controller.setEnabled(true)).toBe('on')
    expect(writes[0]).toMatchObject({
      openAtLogin: true,
      path: '/apps/Signet.exe',
      args: [HIDDEN_LAUNCH_ARGUMENT],
      enabled: true
    })
    expect(controller.state()).toBe('on')
  })

  it('removes the login item when turned off', () => {
    const { controller, writes } = setup({
      initial: settings({
        openAtLogin: true,
        status: 'enabled',
        executableWillLaunchAtLogin: true
      })
    })

    expect(controller.setEnabled(false)).toBe('off')
    expect(writes[0]).toEqual({ openAtLogin: false })
  })

  it('treats a login item disabled in Windows startup settings as off', () => {
    const { controller } = setup({
      initial: settings({
        openAtLogin: true,
        status: 'enabled',
        executableWillLaunchAtLogin: true,
        launchItems: [
          {
            name: 'Signet',
            path: '/apps/Signet.exe',
            args: [HIDDEN_LAUNCH_ARGUMENT],
            scope: 'user',
            enabled: false
          }
        ]
      })
    })

    expect(controller.state()).toBe('off')
  })

  it('surfaces macOS approval separately from on and off', () => {
    const approved = setup({
      platform: 'darwin',
      initial: settings({ openAtLogin: true, status: 'enabled' })
    })
    const approval = setup({
      platform: 'darwin',
      initial: settings({ openAtLogin: true, status: 'requires-approval' })
    })
    const missing = setup({
      platform: 'darwin',
      initial: settings({ openAtLogin: false, status: 'not-found' })
    })

    expect(approved.controller.state()).toBe('on')
    expect(approval.controller.state()).toBe('approval-needed')
    expect(missing.controller.state()).toBe('unavailable')
  })

  it('does not claim success when enabling throws or silently leaves the item off', () => {
    const throwing = setup({ failWrite: true })
    const silent = setup({ ignoreWrite: true })

    expect(throwing.controller.setEnabled(true)).toBe('unavailable')
    expect(throwing.app.setLoginItemSettings).toHaveBeenCalled()
    expect(silent.controller.setEnabled(true)).toBe('unavailable')
    expect(silent.app.setLoginItemSettings).toHaveBeenCalled()
  })
})

describe('the hidden login launch decision', () => {
  it('starts hidden from the Windows argument only when background mode is ready', () => {
    expect(
      shouldLaunchHidden({
        platform: 'win32',
        argv: ['Signet.exe', HIDDEN_LAUNCH_ARGUMENT],
        wasOpenedAtLogin: false,
        backgroundReady: true
      })
    ).toBe(true)
    expect(
      shouldLaunchHidden({
        platform: 'win32',
        argv: ['Signet.exe', HIDDEN_LAUNCH_ARGUMENT],
        wasOpenedAtLogin: false,
        backgroundReady: false
      })
    ).toBe(false)
    expect(
      shouldLaunchHidden({
        platform: 'win32',
        argv: ['Signet.exe'],
        wasOpenedAtLogin: false,
        backgroundReady: true
      })
    ).toBe(false)
  })

  it('starts hidden on macOS only when macOS says the login item opened the app', () => {
    expect(
      shouldLaunchHidden({
        platform: 'darwin',
        argv: [],
        wasOpenedAtLogin: true,
        backgroundReady: true
      })
    ).toBe(true)
    expect(
      shouldLaunchHidden({
        platform: 'darwin',
        argv: [],
        wasOpenedAtLogin: false,
        backgroundReady: true
      })
    ).toBe(false)
  })

  it('never starts hidden on Linux', () => {
    expect(
      shouldLaunchHidden({
        platform: 'linux',
        argv: [HIDDEN_LAUNCH_ARGUMENT],
        wasOpenedAtLogin: true,
        backgroundReady: true
      })
    ).toBe(false)
  })
})
