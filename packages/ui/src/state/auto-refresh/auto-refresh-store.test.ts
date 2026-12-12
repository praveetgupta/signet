import { describe, expect, it } from 'vitest'

import { createMemoryPreferencesStore } from '@ui/services/preferences/preferences-store.ts'
import { createAutoRefreshStore } from '@ui/state/auto-refresh/auto-refresh-store.ts'

const NOW = Date.now()
const HOUR = 60 * 60 * 1000

describe('the automatic-refresh store', () => {
  it('keeps retry backoff readable by the store a restart creates', () => {
    const preferences = createMemoryPreferencesStore()
    const first = createAutoRefreshStore(preferences)

    first.recordAttempts(['a'.repeat(64)], NOW)
    const second = createAutoRefreshStore(preferences)

    expect(second.getAttempt('a'.repeat(64))).toEqual({
      count: 1,
      nextAt: NOW + 6 * HOUR
    })
  })

  it('persists a spent retry budget', () => {
    const preferences = createMemoryPreferencesStore()
    const first = createAutoRefreshStore(preferences)

    first.stopAttempts(['a'.repeat(64)])
    const second = createAutoRefreshStore(preferences)

    expect(second.getAttempt('a'.repeat(64))).toEqual({
      count: 3,
      nextAt: Number.POSITIVE_INFINITY
    })
  })
})
