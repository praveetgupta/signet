import type { RenderProcessGoneDetails } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import {
  createRendererRecoveryHandler,
  decideRendererRecovery,
  RENDERER_RECOVERY_WINDOW_MS
} from '@desktop/main/window-recovery/controller.ts'
import type { RendererRecoveryWindow } from '@desktop/main/window-recovery/types.ts'
import type { Logger } from '@signet/kernel'

const details = (
  reason: RenderProcessGoneDetails['reason']
): RenderProcessGoneDetails => ({ reason, exitCode: 1 })

const logger = () =>
  ({
    warn: vi.fn(),
    error: vi.fn()
  }) as unknown as Logger

const windowFake = () => {
  const window: RendererRecoveryWindow = {
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
    webContents: {
      isDestroyed: vi.fn(() => false),
      reload: vi.fn()
    }
  }

  return window
}

describe('the renderer-recovery decision', () => {
  it('ignores clean exits, deliberate kills and quitting', () => {
    const state = { attempts: 0, since: 0 }

    for (const reason of ['clean-exit', 'killed'] as const)
      expect(
        decideRendererRecovery({ reason, isQuitting: false, now: 1, state })
          .action
      ).toBe('ignore')
    expect(
      decideRendererRecovery({
        reason: 'crashed',
        isQuitting: true,
        now: 1,
        state
      }).action
    ).toBe('ignore')
  })

  it('allows two reloads inside the window, then stops', () => {
    let state = { attempts: 0, since: 0 }
    const first = decideRendererRecovery({
      reason: 'crashed',
      isQuitting: false,
      now: 1_000,
      state
    })
    state = first.state
    const second = decideRendererRecovery({
      reason: 'oom',
      isQuitting: false,
      now: 2_000,
      state
    })
    state = second.state
    const third = decideRendererRecovery({
      reason: 'crashed',
      isQuitting: false,
      now: 3_000,
      state
    })

    expect(first.action).toBe('reload')
    expect(second.action).toBe('reload')
    expect(third.action).toBe('stop')
    expect(state.attempts).toBe(2)
  })

  it('starts a fresh recovery window after a quiet period', () => {
    const state = { attempts: 2, since: 1_000 }
    const decision = decideRendererRecovery({
      reason: 'crashed',
      isQuitting: false,
      now: 1_000 + RENDERER_RECOVERY_WINDOW_MS,
      state
    })

    expect(decision.action).toBe('reload')
    expect(decision.state).toEqual({
      attempts: 1,
      since: 1_000 + RENDERER_RECOVERY_WINDOW_MS
    })
  })
})

describe('the renderer-recovery handler', () => {
  it('reloads the existing window after a crash, preserving whether it was visible or hidden', () => {
    const window = windowFake()
    const handler = createRendererRecoveryHandler({
      logger: logger(),
      isQuitting: () => false,
      now: () => 1
    })

    handler(window, details('crashed'))

    expect(window.webContents.reload).toHaveBeenCalledOnce()
    expect(window.destroy).not.toHaveBeenCalled()
  })

  it('reloads twice, then closes the unusable window instead of entering a crash loop', () => {
    const window = windowFake()
    const handler = createRendererRecoveryHandler({
      logger: logger(),
      isQuitting: () => false,
      now: () => 1
    })

    handler(window, details('crashed'))
    handler(window, details('crashed'))
    handler(window, details('crashed'))

    expect(window.webContents.reload).toHaveBeenCalledTimes(2)
    expect(window.destroy).toHaveBeenCalledOnce()
  })

  it('does not count a crash reported after the window or contents was already destroyed', () => {
    const window = windowFake()
    vi.mocked(window.isDestroyed).mockReturnValueOnce(true)
    const handler = createRendererRecoveryHandler({
      logger: logger(),
      isQuitting: () => false,
      now: () => 1
    })

    handler(window, details('crashed'))
    handler(window, details('crashed'))

    expect(window.webContents.reload).toHaveBeenCalledOnce()
    expect(window.destroy).not.toHaveBeenCalled()
  })

  it('closes the window if the crashed contents cannot be reloaded', () => {
    const window = windowFake()
    vi.mocked(window.webContents.reload).mockImplementation(() => {
      throw new Error('contents gone')
    })
    const handler = createRendererRecoveryHandler({
      logger: logger(),
      isQuitting: () => false,
      now: () => 1
    })

    handler(window, details('crashed'))

    expect(window.destroy).toHaveBeenCalledOnce()
  })
})
