import { describe, expect, it, vi } from 'vitest'

import { revealWindow } from '@desktop/main/window-reveal.ts'

describe('revealWindow', () => {
  it('opens a window when none exists', () => {
    const openWindow = vi.fn()

    revealWindow({ openWindow, allWindows: () => [] })

    expect(openWindow).toHaveBeenCalledOnce()
  })

  it('restores, shows and focuses an existing minimized window', () => {
    const window = {
      isMinimized: vi.fn(() => true),
      restore: vi.fn(),
      show: vi.fn(),
      focus: vi.fn()
    }

    revealWindow({ openWindow: vi.fn(), allWindows: () => [window] })

    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
  })

  it('does not restore a window that is not minimized', () => {
    const window = {
      isMinimized: vi.fn(() => false),
      restore: vi.fn(),
      show: vi.fn(),
      focus: vi.fn()
    }

    revealWindow({ openWindow: vi.fn(), allWindows: () => [window] })

    expect(window.restore).not.toHaveBeenCalled()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
  })
})
