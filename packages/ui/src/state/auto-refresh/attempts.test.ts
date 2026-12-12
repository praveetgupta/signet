import { describe, expect, it } from 'vitest'

import {
  autoRefreshAttemptKey,
  canAutoRefreshAttempt,
  isFinalAutoRefreshAttempt,
  nextAutoRefreshRetryAt,
  recordAutoRefreshAttempt,
  stopAutoRefreshRetry
} from '@ui/state/auto-refresh/attempts.ts'

const HOUR = 60 * 60 * 1000
const NOW = 1_800_000_000_000

describe('automatic-refresh attempts', () => {
  it('keys an app by its current expiry, so a successful refresh starts cleanly', () => {
    const expiresAt = new Date(NOW + 1000)

    const key = autoRefreshAttemptKey('device:account', 'app.one', expiresAt)

    expect(key).toBe(
      'be80142345cc5fd7565fb9b91f66e83b656afe319636c28e01243850fc0abb6f'
    )
    expect(autoRefreshAttemptKey('device:account', 'app.one', expiresAt)).toBe(
      key
    )
    expect(
      autoRefreshAttemptKey('device:account', 'app.one', new Date(NOW + 2000))
    ).not.toBe(key)
  })

  it('backs a failure off for six hours, then twelve, and stops after the third try', () => {
    const first = recordAutoRefreshAttempt(undefined, NOW)

    expect(first).toEqual({ count: 1, nextAt: NOW + 6 * HOUR })
    expect(canAutoRefreshAttempt(first, NOW)).toBe(false)
    expect(canAutoRefreshAttempt(first, NOW + 6 * HOUR - 1)).toBe(false)
    expect(canAutoRefreshAttempt(first, NOW + 6 * HOUR)).toBe(true)

    const secondAt = NOW + 6 * HOUR
    const second = recordAutoRefreshAttempt(first, secondAt)

    expect(second).toEqual({ count: 2, nextAt: secondAt + 12 * HOUR })
    expect(canAutoRefreshAttempt(second, secondAt + 12 * HOUR - 1)).toBe(false)
    expect(canAutoRefreshAttempt(second, secondAt + 12 * HOUR)).toBe(true)

    const thirdAt = secondAt + 12 * HOUR
    const third = recordAutoRefreshAttempt(second, thirdAt)

    expect(third.count).toBe(3)
    expect(canAutoRefreshAttempt(third, thirdAt + 365 * 24 * HOUR)).toBe(false)
  })

  it('names the third try the final one', () => {
    expect(isFinalAutoRefreshAttempt(undefined)).toBe(false)

    const first = recordAutoRefreshAttempt(undefined, NOW)
    expect(isFinalAutoRefreshAttempt(first)).toBe(false)

    const second = recordAutoRefreshAttempt(first, NOW + 6 * HOUR)
    expect(isFinalAutoRefreshAttempt(second)).toBe(true)
  })

  it('spends the retry budget for a failure waiting cannot fix', () => {
    const stopped = stopAutoRefreshRetry()

    expect(stopped.count).toBe(3)
    expect(canAutoRefreshAttempt(stopped, Number.MAX_SAFE_INTEGER)).toBe(false)
    expect(nextAutoRefreshRetryAt(stopped, NOW)).toBeUndefined()
  })

  it('only names a future retry time before the attempt budget is spent', () => {
    expect(nextAutoRefreshRetryAt(undefined, NOW)).toBeUndefined()

    const first = recordAutoRefreshAttempt(undefined, NOW)
    expect(nextAutoRefreshRetryAt(first, NOW)).toBe(NOW + 6 * HOUR)
    expect(nextAutoRefreshRetryAt(first, NOW + 6 * HOUR)).toBeUndefined()

    const third = recordAutoRefreshAttempt(
      recordAutoRefreshAttempt(first, NOW + 6 * HOUR),
      NOW + 18 * HOUR
    )
    expect(nextAutoRefreshRetryAt(third, NOW)).toBeUndefined()
  })
})
