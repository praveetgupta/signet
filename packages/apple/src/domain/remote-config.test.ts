import { describe, expect, it } from 'vitest'

import { validateRemoteAppleConfig } from '@apple/domain/remote-config.ts'

const valid = {
  schemaVersion: 1,
  version: 2,
  overrides: {
    endpoints: {
      gsaService: 'https://gsa.apple.com/grandslam/GsService2',
      legacyDeviceSecurityCode:
        'https://gsa.apple.com/auth/verify/device/{deviceId}/securitycode'
    },
    urlBagClientInfo:
      '<Mac15,7> <macOS;27.0;26A5378j> <com.apple.AuthKit/1 (com.apple.akd/1.0)>',
    defaultIdentity: {
      clientInfo:
        '<MacBookPro13,2> <macOS;13.1;22C65> <com.apple.AuthKit/1 (com.apple.akd/1.0)>',
      userAgent: 'akd/1.0 CFNetwork/1404.0.5 Darwin/22.3.0'
    },
    xcode: {
      appInfo: 'com.apple.gs.xcode.auth',
      xcodeVersion: '27.0 (27A5218g)'
    },
    developer: {
      baseUrl: 'https://developerservices2.apple.com/services/QH65B2/',
      apiBaseUrl: 'https://developerservices2.apple.com/services/v1/',
      apiUserAgent: 'Xcode',
      clientId: 'XABBG36SBA',
      protocolVersion: 'QH65B2'
    }
  }
}

const rejection = (input: unknown): string | undefined => {
  const result = validateRemoteAppleConfig(input)

  return result.ok ? undefined : result.reason
}

describe('validateRemoteAppleConfig', () => {
  it('accepts the strict signed subset', () => {
    expect(validateRemoteAppleConfig(valid)).toEqual({
      ok: true,
      config: valid
    })
    expect(
      validateRemoteAppleConfig({
        schemaVersion: 1,
        version: 1,
        overrides: {}
      }).ok
    ).toBe(true)
  })

  it('rejects structural mistakes and unknown keys', () => {
    expect(rejection(null)).toContain('object')
    expect(rejection({ ...valid, extra: true })).toContain('unknown key')
    expect(rejection({ ...valid, schemaVersion: 2 })).toContain('schemaVersion')
    expect(rejection({ ...valid, version: 0 })).toContain('version')
    expect(rejection({ ...valid, version: 1.5 })).toContain('version')
    expect(
      rejection({
        ...valid,
        overrides: { ...valid.overrides, fallbackAnisetteServers: [] }
      })
    ).toContain('unknown key')
    expect(
      rejection({
        ...valid,
        overrides: {
          endpoints: {
            ...valid.overrides.endpoints,
            madeUp: 'https://gsa.apple.com/x'
          }
        }
      })
    ).toContain('unknown key')
  })

  it('keeps endpoint authority inside apple.com without ambiguity', () => {
    for (const endpoint of [
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- plain HTTP must be refused
      'http://gsa.apple.com/grandslam/GsService2',
      'https://apple.com.evil.example/grandslam/GsService2',
      'https://user:secret@gsa.apple.com/grandslam/GsService2',
      'https://gsa.apple.com:444/grandslam/GsService2',
      'https://gsa.apple.com/grandslam/GsService2?redirect=1',
      'https://gsa.apple.com/grandslam/GsService2#fragment',
      'not a url'
    ])
      expect(
        rejection({
          ...valid,
          overrides: { endpoints: { gsaService: endpoint } }
        })
      ).toContain('apple.com')
  })

  it('rejects control characters and oversized client strings', () => {
    expect(
      rejection({
        ...valid,
        overrides: { urlBagClientInfo: '<mac>\u001f</mac>' }
      })
    ).toContain('printable')
    expect(
      rejection({
        ...valid,
        overrides: { urlBagClientInfo: '<mac>é</mac>' }
      })
    ).toContain('printable')
    expect(
      rejection({
        ...valid,
        overrides: { urlBagClientInfo: 'x'.repeat(513) }
      })
    ).toContain('512')
    expect(
      rejection({
        ...valid,
        overrides: {
          defaultIdentity: { userAgent: 'x'.repeat(257) }
        }
      })
    ).toContain('256')
  })

  it('validates the Xcode and developer identities as bounded tokens', () => {
    expect(
      rejection({
        ...valid,
        overrides: { xcode: { appInfo: 'not a reverse domain' } }
      })
    ).toContain('reverse-domain')
    expect(
      rejection({
        ...valid,
        overrides: { developer: { clientId: 'spaces are wrong' } }
      })
    ).toContain('client token')
    expect(
      rejection({
        ...valid,
        overrides: {
          developer: {
            baseUrl: 'https://developerservices2.apple.com/services/QH65B2'
          }
        }
      })
    ).toContain('ending in /')
    expect(
      rejection({
        ...valid,
        overrides: {
          developer: { apiBaseUrl: 'https://developer.example/services/v1/' }
        }
      })
    ).toContain('apple.com')
    expect(
      rejection({
        ...valid,
        overrides: { developer: { apiUserAgent: 'bad\nagent' } }
      })
    ).toContain('printable')
  })
})
