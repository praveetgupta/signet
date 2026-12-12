import { describe, expect, it } from 'vitest'

import { createMemoryPreferencesStore } from '@ui/services/preferences/preferences-store.ts'
import {
  readAutoRefreshAttempts,
  writeAutoRefreshAttempts
} from '@ui/state/auto-refresh/attempts-store.ts'
import { AutoRefreshKey } from '@ui/state/auto-refresh/constants.ts'

const NOW = 1_800_000_000_000
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const key = (prefix: string) => prefix.repeat(64).slice(0, 64)
const numberedKey = (index: number) => index.toString(16).padStart(64, '0')

const seed = (value: unknown) =>
  createMemoryPreferencesStore({
    [AutoRefreshKey.attempts]:
      typeof value === 'string' ? value : JSON.stringify(value)
  })

describe('automatic-refresh attempt persistence', () => {
  it('round-trips a bounded retry across a restart', () => {
    const preferences = createMemoryPreferencesStore()
    const attempts = new Map([[key('a'), { count: 1, nextAt: NOW + 6 * HOUR }]])

    writeAutoRefreshAttempts(preferences, attempts, NOW)

    expect(readAutoRefreshAttempts(preferences, NOW + 1000)).toEqual(attempts)
  })

  it('round-trips a spent retry budget without JSON Infinity', () => {
    const preferences = createMemoryPreferencesStore()
    writeAutoRefreshAttempts(
      preferences,
      new Map([[key('a'), { count: 3, nextAt: Number.POSITIVE_INFINITY }]]),
      NOW
    )

    expect(preferences.read(AutoRefreshKey.attempts)).not.toContain('Infinity')
    expect(readAutoRefreshAttempts(preferences, NOW + 1000)).toEqual(
      new Map([[key('a'), { count: 3, nextAt: Number.POSITIVE_INFINITY }]])
    )
  })

  it('drops malformed, far-future, or oversized stored state instead of trusting it', () => {
    const valid = {
      count: 2,
      nextAt: NOW + HOUR,
      updatedAt: NOW
    }
    const preferences = seed({
      version: 1,
      attempts: {
        [key('d')]: valid,
        'bad-count': { ...valid, count: 1.5 },
        'bad-next': { ...valid, count: 1, nextAt: null },
        'far-future': { ...valid, nextAt: NOW + 2 * DAY },
        'negative-next': { ...valid, nextAt: -1 },
        'bad-updated': { ...valid, updatedAt: 'now' },
        'future-updated': { ...valid, updatedAt: NOW + 6 * 60 * 1000 }
      }
    })
    const corrupt = seed('{not json')
    const wrongVersion = seed({ version: 2, attempts: { [key('d')]: valid } })

    expect(readAutoRefreshAttempts(preferences, NOW)).toEqual(
      new Map([[key('d'), { count: 2, nextAt: NOW + HOUR }]])
    )
    expect(readAutoRefreshAttempts(corrupt, NOW).size).toBe(0)
    expect(readAutoRefreshAttempts(wrongVersion, NOW).size).toBe(0)
  })

  it('drops keys that are not retry digests', () => {
    const preferences = seed({
      version: 1,
      attempts: {
        ['x'.repeat(1025)]: {
          count: 1,
          nextAt: NOW + HOUR,
          updatedAt: NOW
        }
      }
    })

    expect(readAutoRefreshAttempts(preferences, NOW).size).toBe(0)
  })

  it('ages out untouched retry state and caps the number of entries', () => {
    const preferences = createMemoryPreferencesStore()
    writeAutoRefreshAttempts(
      preferences,
      new Map([[key('e'), { count: 1, nextAt: NOW + HOUR }]]),
      NOW
    )
    expect(readAutoRefreshAttempts(preferences, NOW + 46 * DAY).size).toBe(0)

    const many = new Map(
      Array.from({ length: 200 }, (_, index) => [
        numberedKey(index),
        { count: 1, nextAt: NOW + HOUR }
      ])
    )
    writeAutoRefreshAttempts(preferences, many, NOW + 47 * DAY)
    const read = readAutoRefreshAttempts(preferences, NOW + 47 * DAY)

    expect(read.size).toBe(128)
    expect(read.has(numberedKey(0))).toBe(true)
    expect(read.has(numberedKey(199))).toBe(false)
  })

  it('merges another window conservatively instead of erasing or weakening its backoff', () => {
    const preferences = createMemoryPreferencesStore()
    writeAutoRefreshAttempts(
      preferences,
      new Map([
        [key('a'), { count: 2, nextAt: NOW + 12 * HOUR }],
        [key('b'), { count: 1, nextAt: NOW + 6 * HOUR }]
      ]),
      NOW
    )

    writeAutoRefreshAttempts(
      preferences,
      new Map([
        [key('a'), { count: 1, nextAt: NOW + HOUR }],
        [key('c'), { count: 1, nextAt: NOW + 2 * HOUR }]
      ]),
      NOW + 1000
    )

    expect(readAutoRefreshAttempts(preferences, NOW + 2000)).toEqual(
      new Map([
        [key('a'), { count: 2, nextAt: NOW + 12 * HOUR }],
        [key('b'), { count: 1, nextAt: NOW + 6 * HOUR }],
        [key('c'), { count: 1, nextAt: NOW + 2 * HOUR }]
      ])
    )
  })
})
