import { describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => {
  class FakeBrowserWindow {
    static readonly instances: FakeBrowserWindow[] = []
    readonly contentsHandlers = new Map<
      string,
      (event: unknown, details: unknown) => void
    >()
    readonly webContents = {
      on: vi.fn(
        (
          event: string,
          listener: (event: unknown, details: unknown) => void
        ) => {
          this.contentsHandlers.set(event, listener)
        }
      ),
      isDestroyed: vi.fn(() => false)
    }
    readonly isDestroyed = vi.fn(() => false)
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
  RENDERER_UNRESPONSIVE_GRACE_MS,
  shouldHideWindowOnClose
} from '@desktop/main/window.ts'
import type { Logger } from '@signet/kernel'

const logger = {
  info: vi.fn(),
  warn: vi.fn(),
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

describe('renderer recovery wiring', () => {
  it('reports a live gone renderer to the recovery handler', async () => {
    const onRendererGone = vi.fn()
    await createMainWindow(logger, connect, { onRendererGone })
    const window = latestWindow()
    const gone = { reason: 'crashed', exitCode: 1 }

    window?.contentsHandlers.get('render-process-gone')?.({}, gone)

    expect(onRendererGone).toHaveBeenCalledWith(window, gone)
  })

  it('does not recover a renderer whose contents was already destroyed', async () => {
    const onRendererGone = vi.fn()
    await createMainWindow(logger, connect, { onRendererGone })
    const window = latestWindow()
    window?.webContents.isDestroyed.mockReturnValue(true)

    window?.contentsHandlers.get('render-process-gone')?.(
      {},
      { reason: 'killed', exitCode: 0 }
    )

    expect(onRendererGone).not.toHaveBeenCalled()
  })
})

describe('renderer responsiveness wiring', () => {
  it('reports a renderer that stays unresponsive past the grace period', async () => {
    vi.useFakeTimers()
    try {
      const onRendererUnresponsive = vi.fn()
      await createMainWindow(logger, connect, { onRendererUnresponsive })
      const window = latestWindow()

      window?.contentsHandlers.get('unresponsive')?.({}, {})
      vi.advanceTimersByTime(RENDERER_UNRESPONSIVE_GRACE_MS - 1)
      expect(onRendererUnresponsive).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)

      expect(onRendererUnresponsive).toHaveBeenCalledWith(window)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not recover a renderer that becomes responsive again in time', async () => {
    vi.useFakeTimers()
    try {
      const onRendererUnresponsive = vi.fn()
      await createMainWindow(logger, connect, { onRendererUnresponsive })
      const window = latestWindow()

      window?.contentsHandlers.get('unresponsive')?.({}, {})
      vi.advanceTimersByTime(RENDERER_UNRESPONSIVE_GRACE_MS / 2)
      window?.contentsHandlers.get('responsive')?.({}, {})
      vi.advanceTimersByTime(RENDERER_UNRESPONSIVE_GRACE_MS * 2)

      expect(onRendererUnresponsive).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
