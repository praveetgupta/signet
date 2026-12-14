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
        bundleId: ' dev.signet.custom ',
        stripExtensions: true
      })
    ).toEqual({
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom',
      stripExtensions: true
    })
    expect(normalizeInstallCustomization({ stripExtensions: true })).toEqual({
      stripExtensions: true
    })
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

  it('plans no App IDs for optional extensions when they are stripped, but keeps Watch app pieces', () => {
    const base = inspectionFor('com.example.app', 'Original')
    const inspection = {
      ...base,
      nested: [
        {
          path: 'PlugIns/Share.appex',
          kind: 'appex' as const,
          identifier: 'com.example.app.share',
          name: 'Share'
        },
        {
          path: 'Watch/WatchApp.app',
          kind: 'watch-app' as const,
          identifier: 'com.example.app.watch',
          name: 'Watch'
        },
        {
          path: 'Watch/WatchApp.app/PlugIns/WatchExtension.appex',
          kind: 'appex' as const,
          identifier: 'com.example.app.watch.extension',
          name: 'Watch Extension'
        }
      ]
    }
    const identity = identityFor(inspection, 'TEAMID', {
      stripExtensions: true
    })

    expect(identity.bundles.map((bundle) => bundle.identifier)).toEqual([
      'com.example.app.TEAMID',
      'com.example.app.TEAMID.watch',
      'com.example.app.TEAMID.watch.extension'
    ])
  })

  it('applies a reviewed main-executable memory capability without changing nested bundles', () => {
    const base = inspectionFor('com.example.app', 'Original')
    const inspection = {
      ...base,
      nested: [
        {
          path: 'PlugIns/Helper.appex',
          kind: 'appex' as const,
          identifier: 'com.example.app.helper',
          name: 'Helper'
        }
      ]
    }
    const identity = identityFor(inspection, 'TEAMID', undefined, true)

    expect(identity.bundles[0]).toMatchObject({ increasedMemoryLimit: true })
    expect(identity.bundles[1]).not.toMatchObject({
      increasedMemoryLimit: true
    })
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
