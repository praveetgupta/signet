import type { BrowserWindow, Menu, nativeImage, Tray } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import {
  createBackgroundController,
  shouldQuitWhenAllWindowsClose
} from '@desktop/main/background/controller.ts'
import type { BackgroundControllerDeps } from '@desktop/main/background/types.ts'
import type { Logger } from '@signet/kernel'

type FakeImage = {
  readonly path: string
  readonly isEmpty: ReturnType<typeof vi.fn>
  readonly setTemplateImage: ReturnType<typeof vi.fn>
}

type FakeTrayInstance = {
  readonly image: FakeImage
  readonly listeners: Record<string, () => void>
  destroy: ReturnType<typeof vi.fn>
  on(event: string, listener: () => void): void
  setContextMenu: ReturnType<typeof vi.fn>
  setToolTip: ReturnType<typeof vi.fn>
}

const setup = ({
  platform = 'win32',
  enabled = false,
  failTray = false,
  emptyImage = false
}: {
  platform?: NodeJS.Platform
  enabled?: boolean
  failTray?: boolean
  emptyImage?: boolean
} = {}) => {
  let preferenceState = enabled
  const preference = {
    isEnabled: vi.fn(() => preferenceState),
    setEnabled: vi.fn((next: boolean) => {
      preferenceState = next
    })
  }
  const images: FakeImage[] = []
  const trays: FakeTrayInstance[] = []
  class FakeTray implements FakeTrayInstance {
    readonly listeners: Record<string, () => void> = {}
    readonly destroy = vi.fn()
    readonly setContextMenu = vi.fn()
    readonly setToolTip = vi.fn()

    readonly image: FakeImage

    constructor(image: FakeImage) {
      if (failTray) throw new Error('no tray')
      this.image = image
      trays.push(this)
    }

    on(event: string, listener: () => void) {
      this.listeners[event] = listener
    }
  }
  const menuTemplate: unknown[] = []
  const MenuStatic = {
    buildFromTemplate: vi.fn((template: unknown[]) => {
      menuTemplate.push(...template)

      return template
    })
  } as unknown as typeof Menu
  const imageMock = {
    createFromPath: vi.fn((path: string) => {
      const image = {
        path,
        isEmpty: vi.fn(() => emptyImage),
        setTemplateImage: vi.fn()
      }
      images.push(image)

      return image
    })
  } as unknown as typeof nativeImage
  const openWindow = vi.fn()
  const window = {
    isMinimized: vi.fn(() => false),
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn()
  } as unknown as BrowserWindow
  let windows: BrowserWindow[] = []
  const logger = { error: vi.fn() } as unknown as Logger
  const deps: BackgroundControllerDeps = {
    preference,
    platform,
    openWindow,
    allWindows: () => windows,
    trayIconPath: '/resources/tray.ico',
    templateIconPath: '/resources/trayTemplate.png',
    Tray: FakeTray as unknown as typeof Tray,
    Menu: MenuStatic,
    nativeImage: imageMock,
    logger
  }
  const controller = createBackgroundController(deps)

  return {
    controller,
    preference,
    images,
    trays,
    menuTemplate,
    openWindow,
    window,
    logger,
    setWindows: (next: BrowserWindow[]) => {
      windows = next
    }
  }
}

describe('the background-mode controller', () => {
  it('stays off by default: no tray and close does not hide', () => {
    const { controller, trays } = setup()

    expect(controller.isEnabled()).toBe(false)
    expect(controller.shouldHideOnClose()).toBe(false)
    expect(trays).toHaveLength(0)
  })

  it('creates a Windows tray only when enabled, then close may hide', () => {
    const { controller, trays, images, menuTemplate } = setup()

    controller.setEnabled(true)

    expect(controller.isEnabled()).toBe(true)
    expect(controller.shouldHideOnClose()).toBe(true)
    expect(trays).toHaveLength(1)
    expect(images[0]?.path).toBe('/resources/tray.ico')
    expect(menuTemplate[0]).toMatchObject({ label: 'Open Signet' })
    expect(menuTemplate[2]).toMatchObject({ role: 'quit' })
    expect(trays[0]?.listeners.click).toBeDefined()

    controller.setEnabled(false)
    expect(controller.shouldHideOnClose()).toBe(false)
    expect(trays[0]?.destroy).toHaveBeenCalledOnce()
  })

  it('rebuilds the tray menu with a bounded, plain localized Open label', () => {
    const { controller, menuTemplate, trays } = setup()

    controller.setEnabled(true)
    controller.setOpenLabel('  Signet\u202e öffnen\n')

    expect(menuTemplate.at(-3)).toMatchObject({ label: 'Signet öffnen' })
    expect(trays[0]?.setContextMenu).toHaveBeenCalledTimes(2)

    controller.setOpenLabel(42)
    expect(menuTemplate.at(-3)).toMatchObject({ label: 'Open Signet' })

    controller.setOpenLabel('x'.repeat(80))
    expect((menuTemplate.at(-3) as { label: string }).label).toHaveLength(60)
  })

  it('uses a label received before the tray exists', () => {
    const { controller, menuTemplate } = setup()

    controller.setOpenLabel('Ouvrir Signet')
    controller.setEnabled(true)

    expect(menuTemplate[0]).toMatchObject({ label: 'Ouvrir Signet' })
  })

  it('brings a window back before removing the tray when disabled', () => {
    const { controller, openWindow, trays } = setup()

    controller.setEnabled(true)
    controller.setEnabled(false)

    expect(openWindow).toHaveBeenCalledOnce()
    expect(trays[0]?.destroy).toHaveBeenCalledOnce()
  })

  it('uses a template icon in the macOS menu bar when the preference was already on', () => {
    const { controller, images, trays } = setup({
      platform: 'darwin',
      enabled: true
    })

    expect(controller.shouldHideOnClose()).toBe(true)
    expect(trays).toHaveLength(1)
    expect(images[0]?.path).toBe('/resources/trayTemplate.png')
    expect(images[0]?.setTemplateImage).toHaveBeenCalledWith(true)
    expect(trays[0]?.listeners.click).toBeUndefined()
  })

  it('treats a missing icon file as a tray failure instead of hiding behind nothing', () => {
    const { controller } = setup({ emptyImage: true })

    expect(() => controller.setEnabled(true)).toThrow(
      'the tray icon image is empty'
    )
    expect(controller.isEnabled()).toBe(false)
    expect(controller.shouldHideOnClose()).toBe(false)
  })

  it('never hides without a tray when the tray cannot be created', () => {
    const failure = setup({ enabled: true, failTray: true })

    expect(failure.controller.isEnabled()).toBe(true)
    expect(failure.controller.shouldHideOnClose()).toBe(false)
    expect(failure.logger.error).toHaveBeenCalled()

    const enabling = setup({ failTray: true })
    expect(() => enabling.controller.setEnabled(true)).toThrow('no tray')
    expect(enabling.controller.isEnabled()).toBe(false)
    expect(enabling.controller.shouldHideOnClose()).toBe(false)
  })

  it('ignores enablement on Linux, where tray support is inconsistent', () => {
    const { controller, trays, preference } = setup({ platform: 'linux' })

    controller.setEnabled(true)

    expect(controller.isEnabled()).toBe(false)
    expect(controller.shouldHideOnClose()).toBe(false)
    expect(preference.setEnabled).toHaveBeenCalledWith(false)
    expect(trays).toHaveLength(0)
  })

  it('quits with the last window only when no usable tray is the app presence', () => {
    expect(
      shouldQuitWhenAllWindowsClose({
        platform: 'win32',
        backgroundReady: false
      })
    ).toBe(true)
    expect(
      shouldQuitWhenAllWindowsClose({
        platform: 'win32',
        backgroundReady: true
      })
    ).toBe(false)
    expect(
      shouldQuitWhenAllWindowsClose({
        platform: 'darwin',
        backgroundReady: false
      })
    ).toBe(false)
  })

  it('opens the existing hidden window from the tray, or recreates one after a crash', () => {
    const { controller, menuTemplate, openWindow, window, setWindows } = setup()
    controller.setEnabled(true)
    const open = (menuTemplate[0] as { click: () => void }).click

    open()
    expect(openWindow).toHaveBeenCalledOnce()

    setWindows([window])
    open()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(openWindow).toHaveBeenCalledOnce()
  })
})
