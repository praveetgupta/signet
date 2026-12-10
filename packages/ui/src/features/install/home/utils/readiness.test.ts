import { describe, expect, it } from 'vitest'

import { installReadiness } from '@ui/features/install/home/utils/readiness.ts'

describe('installReadiness', () => {
  it('never calls a device or Apple ID ready while either is still being checked', () => {
    expect(installReadiness('checking', 'ready', true)).toMatchObject({
      isReady: false,
      reasonKey: 'install.readiness.checking'
    })
    expect(installReadiness('ready', 'checking', true)).toMatchObject({
      isReady: false,
      reasonKey: 'install.readiness.checking'
    })
  })

  it('still distinguishes an empty device list and an empty account list', () => {
    expect(installReadiness(undefined, 'ready', true).reasonKey).toBe(
      'install.readiness.noDevice'
    )
    expect(installReadiness('ready', undefined, true).reasonKey).toBe(
      'install.readiness.noAccount'
    )
  })
})
