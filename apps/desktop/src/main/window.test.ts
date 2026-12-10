import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { isPackaged: true },
  BrowserWindow: class {},
  screen: {
    getPrimaryDisplay: () => ({ workAreaSize: { width: 1440, height: 900 } })
  }
}))

import { shouldHideWindowOnClose } from '@desktop/main/window.ts'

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
