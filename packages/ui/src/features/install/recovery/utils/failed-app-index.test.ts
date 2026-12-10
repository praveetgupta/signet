import { describe, expect, it } from 'vitest'

import { failedAppIndex } from '@ui/features/install/recovery/utils/failed-app-index.ts'

describe('failedAppIndex', () => {
  it('reads the app number from per-app steps', () => {
    expect(failedAppIndex('resolve-0')).toBe(0)
    expect(failedAppIndex('inspect-0')).toBe(0)
    expect(failedAppIndex('sign-12')).toBe(12)
  })

  it('reads the app number an input-resolution failure carries', () => {
    expect(failedAppIndex('', { sourceIndex: 1 })).toBe(1)
    expect(failedAppIndex('', { sourceIndex: -1 })).toBeUndefined()
    expect(failedAppIndex('', { sourceIndex: '1' })).toBeUndefined()
  })

  it('leaves device, account and profile steps without an app', () => {
    expect(failedAppIndex('device')).toBeUndefined()
    expect(failedAppIndex('app-ids')).toBeUndefined()
    expect(failedAppIndex('profiles-0')).toBeUndefined()
  })
})
