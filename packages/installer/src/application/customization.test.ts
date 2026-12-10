import { describe, expect, it } from 'vitest'

import { inspectionFor } from '@installer/__tests__/fakes.ts'
import {
  identityFor,
  normalizeInstallCustomization
} from '@installer/application/customization.ts'
import { ErrorCode } from '@signet/kernel'

describe('install customization', () => {
  it('trims empty fields away and keeps valid choices', () => {
    expect(normalizeInstallCustomization(undefined)).toBeUndefined()
    expect(
      normalizeInstallCustomization({ displayName: ' ', bundleId: '' })
    ).toBeUndefined()
    expect(
      normalizeInstallCustomization({
        displayName: '  Custom App  ',
        bundleId: ' dev.signet.custom '
      })
    ).toEqual({ displayName: 'Custom App', bundleId: 'dev.signet.custom' })
  })

  it('refuses unsafe or malformed custom identities', () => {
    for (const customize of [
      { bundleId: 'not-a-bundle-id' },
      { bundleId: 'bad..example.com' },
      { bundleId: '-bad.example.com' },
      { bundleId: 'bad-.example.com' },
      { bundleId: `dev.${'x'.repeat(160)}` },
      { displayName: 'bad\nname' }
    ])
      expect(() => normalizeInstallCustomization(customize)).toThrow(
        expect.objectContaining({ code: ErrorCode.InvalidBundle })
      )
  })

  it('uses the replacement ID for nested bundles and the display name for the main App ID', () => {
    const inspection = inspectionFor('com.example.app', 'Original')
    const identity = identityFor(inspection, 'TEAMID', {
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom'
    })

    expect(identity.newMainBundleId).toBe('dev.signet.custom')
    expect(identity.bundles[0]).toEqual({
      identifier: 'dev.signet.custom',
      name: 'Custom App'
    })
  })
})
