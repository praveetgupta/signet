import { describe, expect, it, vi } from 'vitest'

import { silentLogger } from '@signet/kernel'
import { automaticAttention } from '@ui/features/apps/utils/attention.ts'

const input = {
  kind: 'automatic-refresh-question' as const,
  title: 'title',
  body: 'body'
}

describe('automaticAttention', () => {
  it('does nothing when the window already has focus', async () => {
    const showAttention = vi.fn(async () => true)
    const reveal = vi.fn(async () => undefined)

    await expect(
      automaticAttention({
        focused: true,
        input,
        notifications: { showAttention },
        backgroundMode: {
          isEnabled: async () => true,
          setEnabled: async () => undefined,
          reveal
        },
        logger: silentLogger
      })
    ).resolves.toBe(true)
    expect(showAttention).not.toHaveBeenCalled()
    expect(reveal).not.toHaveBeenCalled()
  })

  it('uses a native notification instead of revealing', async () => {
    const showAttention = vi.fn(async () => true)
    const reveal = vi.fn(async () => undefined)

    await expect(
      automaticAttention({
        focused: false,
        input,
        notifications: { showAttention },
        backgroundMode: {
          isEnabled: async () => true,
          setEnabled: async () => undefined,
          reveal
        },
        logger: silentLogger
      })
    ).resolves.toBe(true)
    expect(showAttention).toHaveBeenCalledWith(input)
    expect(reveal).not.toHaveBeenCalled()
  })

  it('falls back to revealing when a notification is unavailable or fails', async () => {
    for (const showAttention of [
      vi.fn(async () => false),
      vi.fn(async () => {
        throw new Error('no notification server')
      })
    ]) {
      const reveal = vi.fn(async () => undefined)
      await expect(
        automaticAttention({
          focused: false,
          input,
          notifications: { showAttention },
          backgroundMode: {
            isEnabled: async () => true,
            setEnabled: async () => undefined,
            reveal
          },
          logger: silentLogger
        })
      ).resolves.toBe(true)
      expect(reveal).toHaveBeenCalledOnce()
    }
  })

  it('reports false when the fallback window reveal fails', async () => {
    await expect(
      automaticAttention({
        focused: false,
        input,
        backgroundMode: {
          isEnabled: async () => true,
          setEnabled: async () => undefined,
          reveal: async () => {
            throw new Error('no window')
          }
        },
        logger: silentLogger
      })
    ).resolves.toBe(false)
  })
})
