import { describe, expect, it } from 'vitest'

import { ErrorCode } from '@signet/kernel'
import { installReadiness } from '@ui/features/install/home/utils/readiness.ts'

describe('installReadiness', () => {
  it('never calls a device or Apple ID ready while either is still being checked', () => {
    expect(installReadiness('checking', 'ready')).toMatchObject({
      isReady: false,
      reasonKey: 'install.readiness.checking'
    })
    expect(installReadiness('ready', 'checking')).toMatchObject({
      isReady: false,
      reasonKey: 'install.readiness.checking'
    })
  })

  it('still distinguishes an empty device list and an empty account list', () => {
    expect(installReadiness(undefined, 'ready').reasonKey).toBe(
      'install.readiness.noDevice'
    )
    expect(installReadiness('ready', undefined).reasonKey).toBe(
      'install.readiness.noAccount'
    )
  })

  it('waits for the plan, then blocks an app the device cannot run', () => {
    expect(
      installReadiness('ready', 'ready', { isPending: true })
    ).toMatchObject({
      isReady: false,
      reasonKey: 'downloadProgress.checking'
    })
    expect(
      installReadiness('ready', 'ready', {
        compatibility: {
          code: ErrorCode.UnsupportedIos,
          data: { minimumOSVersion: '27.0', iosVersion: '26.1' }
        }
      })
    ).toMatchObject({
      isReady: false,
      reasonKey: 'errors.signer.unsupported_ios.title'
    })
  })

  it('still blocks the install when the App IDs are not enough', () => {
    expect(
      installReadiness('ready', 'ready', { hasEnoughAppIds: false })
    ).toMatchObject({
      isReady: false,
      reasonKey: 'install.readiness.appIds'
    })
  })
})
