import { describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => {
  class FakeBrowserWindow {
    static readonly instances: FakeBrowserWindow[] = []
    readonly webContents = { on: vi.fn() }
    readonly show = vi.fn()
    readonly hide = vi.fn()
    readonly loadFile = vi.fn(async () => undefined)
    readonly loadURL = vi.fn(async () => undefined)
    readonly onceHandlers = new Map<string, () => void>()

    constructor() {
      FakeBrowserWindow.instances.push(this)
    }

    on(): void {}

    once(event: string, listener: () => void): void {
      this.onceHandlers.set(event, listener)
    }
  }

  return {
    app: { isPackaged: true },
    BrowserWindow: FakeBrowserWindow,
    screen: {
      getPrimaryDisplay: () => ({ workAreaSize: { width: 1440, height: 900 } })
    }
  }
})

vi.mock('electron', () => electronMock)

import {
  createMainWindow,
  shouldHideWindowOnClose
} from '@desktop/main/window.ts'
import type { Logger } from '@signet/kernel'

const logger = {
  info: vi.fn(),
  error: vi.fn()
} as unknown as Logger
const connect = vi.fn()
const latestWindow = () =>
  electronMock.BrowserWindow.instances.at(-1) as
    | InstanceType<typeof electronMock.BrowserWindow>
    | undefined

describe('the close-to-background decision', () => {
  it('hides only for the opted-in background mode', () => {
    expect(
      shouldHideWindowOnClose({
        isQuitting: false,
        isInstallingUpdate: false,
        backgroundMode: true
      })
    ).toBe(true)
    expect(
      shouldHideWindowOnClose({
        isQuitting: false,
        isInstallingUpdate: false,
        backgroundMode: false
      })
    ).toBe(false)
  })

  it('never hides while quitting or replacing the app with an update', () => {
    for (const state of [
      { isQuitting: true, isInstallingUpdate: false },
      { isQuitting: false, isInstallingUpdate: true },
      { isQuitting: true, isInstallingUpdate: true }
    ])
      expect(shouldHideWindowOnClose({ ...state, backgroundMode: true })).toBe(
        false
      )
  })
})

describe('the hidden first frame', () => {
  it('shows a normal window when its first frame is ready', async () => {
    await createMainWindow(logger, connect)

    latestWindow()?.onceHandlers.get('ready-to-show')?.()

    expect(latestWindow()?.show).toHaveBeenCalledTimes(1)
  })

  it('loads but does not show a window started hidden at login', async () => {
    await createMainWindow(logger, connect, { startHidden: true })

    latestWindow()?.onceHandlers.get('ready-to-show')?.()

    expect(latestWindow()?.loadFile).toHaveBeenCalled()
    expect(latestWindow()?.show).not.toHaveBeenCalled()
  })
})
