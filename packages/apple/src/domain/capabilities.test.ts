import { describe, expect, it } from 'vitest'

import {
  capabilityFeatureUpdates,
  relationshipCapabilityIds,
  v1CapabilityUpdates
} from '@apple/domain/capabilities.ts'

const declaredCapabilities = [
  { kind: 'healthkit' },
  { kind: 'homekit' },
  { kind: 'inter-app-audio' },
  { kind: 'wireless-accessory-configuration' },
  { kind: 'push-notifications' },
  { kind: 'associated-domains' },
  { kind: 'siri' },
  { kind: 'multipath' },
  { kind: 'nfc-tag-reading' },
  { kind: 'hotspot' },
  { kind: 'access-wifi-information' },
  { kind: 'autofill-credential-provider' },
  { kind: 'game-center' },
  { kind: 'group-activities' },
  { kind: 'network-extensions' },
  { kind: 'personal-vpn' },
  { kind: 'classkit' },
  { kind: 'sign-in-with-apple' },
  { kind: 'wifi-aware' },
  { kind: 'low-latency-hls' },
  { kind: 'extended-virtual-addressing' },
  { kind: 'user-fonts' },
  { kind: 'sustained-execution' }
] as const

describe('capabilityFeatureUpdates', () => {
  it('uses the evidence-backed legacy feature keys for free-team capabilities only', () => {
    expect(capabilityFeatureUpdates(declaredCapabilities)).toEqual([
      { key: 'HK421J6T7P', value: true },
      { key: 'homeKit', value: true },
      { key: 'IAD53UNK2F', value: true },
      { key: 'WC421J6T7P', value: true }
    ])
  })

  it('deduplicates portal features across entitlement forms', () => {
    expect(
      capabilityFeatureUpdates([
        { kind: 'healthkit' },
        { kind: 'healthkit' },
        { kind: 'data-protection', level: 'complete' },
        { kind: 'data-protection', level: 'unless-open' }
      ])
    ).toEqual([
      { key: 'HK421J6T7P', value: true },
      { key: 'dataProtection', value: 'unlessopen' }
    ])
  })
})

describe('v1CapabilityUpdates', () => {
  it('uses the documented developer-services capability identifiers', () => {
    expect(v1CapabilityUpdates(declaredCapabilities, true)).toEqual([
      { featureKey: 'push', capabilityId: 'PUSH_NOTIFICATIONS' },
      { featureKey: 'SKC3T5S89Y', capabilityId: 'ASSOCIATED_DOMAINS' },
      { featureKey: 'SI015DKUHP', capabilityId: 'SIRIKIT' },
      { featureKey: 'MP49FN762P', capabilityId: 'MULTIPATH' },
      { featureKey: 'NFCTRMAY17', capabilityId: 'NFC_TAG_READING' },
      { featureKey: 'HSC639VEI8', capabilityId: 'HOT_SPOT' },
      {
        featureKey: 'AWEQ28MY3E',
        capabilityId: 'ACCESS_WIFI_INFORMATION'
      },
      {
        featureKey: 'CPEQ28MX4E',
        capabilityId: 'AUTOFILL_CREDENTIAL_PROVIDER'
      },
      { featureKey: 'gameCenter', capabilityId: 'GAME_CENTER' },
      { featureKey: 'GROUP_ACTIVITIES', capabilityId: 'GROUP_ACTIVITIES' },
      { featureKey: 'NWEXT04537', capabilityId: 'NETWORK_EXTENSIONS' },
      { featureKey: 'V66P55NK2I', capabilityId: 'PERSONAL_VPN' },
      { featureKey: 'PKTJAN2017', capabilityId: 'CLASSKIT' },
      {
        featureKey: 'APPLE_ID_AUTH',
        capabilityId: 'APPLE_ID_AUTH',
        settings: [
          {
            key: 'APPLE_ID_AUTH_APP_CONSENT',
            options: [{ key: 'PRIMARY_APP_CONSENT' }]
          }
        ]
      },
      { featureKey: 'WIFI_AWARE', capabilityId: 'WIFI_AWARE' },
      {
        featureKey: 'COREMEDIA_HLS_LOW_LATENCY',
        capabilityId: 'COREMEDIA_HLS_LOW_LATENCY'
      },
      {
        featureKey: 'EXTENDED_VIRTUAL_ADDRESSING',
        capabilityId: 'EXTENDED_VIRTUAL_ADDRESSING'
      },
      { featureKey: 'FONT_INSTALLATION', capabilityId: 'FONT_INSTALLATION' }
    ])
  })

  it('omits paid-team capabilities when they are not eligible', () => {
    expect(v1CapabilityUpdates(declaredCapabilities, false)).toEqual([])
  })
})
describe('relationshipCapabilityIds', () => {
  it('keeps portal-web-only capabilities out of ordinary v1 creates', () => {
    expect(relationshipCapabilityIds(declaredCapabilities, true)).toEqual([
      'SUSTAINED_EXECUTION'
    ])
    expect(
      v1CapabilityUpdates(declaredCapabilities, true).map(
        ({ capabilityId }) => capabilityId
      )
    ).not.toContain('SUSTAINED_EXECUTION')
  })

  it('omits relationship capabilities when paid-team capabilities are not eligible', () => {
    expect(relationshipCapabilityIds(declaredCapabilities, false)).toEqual([])
  })
})
