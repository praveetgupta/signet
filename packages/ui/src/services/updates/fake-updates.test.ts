import { afterEach, describe, expect, it, vi } from 'vitest'

import { updatesFromSearch } from '@ui/services/updates/fake-updates.ts'

describe('browser fake updates', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays an explicit check that finds the sample manual update', () => {
    vi.useFakeTimers()
    const updates = updatesFromSearch('')
    expect(updates.current()).toEqual({ phase: 'idle' })

    updates.retry()
    expect(updates.current()).toEqual({ phase: 'checking' })
    updates.retry()
    vi.advanceTimersByTime(700)

    expect(updates.current()).toMatchObject({
      phase: 'manual',
      packageType: 'msi'
    })
  })

  it('keeps an explicitly scripted screen fixed', () => {
    const updates = updatesFromSearch('?update=downloading')
    expect(updates.current()).toMatchObject({ phase: 'downloading' })

    updates.retry()

    expect(updates.current()).toMatchObject({ phase: 'downloading' })
  })
})
