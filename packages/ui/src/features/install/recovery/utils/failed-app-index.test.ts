import { describe, expect, it } from 'vitest'

import { failedAppIndex } from '@ui/features/install/recovery/utils/failed-app-index.ts'

describe('failedAppIndex', () => {
  it('reads the app number from per-app steps', () => {
    expect(failedAppIndex('inspect-0')).toBe(0)
    expect(failedAppIndex('sign-12')).toBe(12)
  })

  it('leaves device, account and profile steps without an app', () => {
    expect(failedAppIndex('device')).toBeUndefined()
    expect(failedAppIndex('app-ids')).toBeUndefined()
    expect(failedAppIndex('profiles-0')).toBeUndefined()
  })
})
