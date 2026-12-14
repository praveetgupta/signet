// Legacy App ID feature keys for capabilities with evidence-backed Xcode/developer-services behavior. The opaque
// keys are the same keys used by fastlane, Plume/OneDuo and AltSign; Apple's supported-capabilities table determines
// free-team eligibility. Paid-team-only capabilities use Apple's documented v1 identifiers where available.
// fastlane/Expo/apple-utils corroborate Extended Virtual Addressing, user fonts and Group Activities; xtool
// supplies WiFi Aware's raw private type. apple-utils/shipthis corroborate Sustained Execution, which Signet
// sends with fastlane's web-session relationship PATCH shape because AirBuild classifies it as Developer-Portal-only.

import type {
  CapabilityRequest,
  CapabilityV1Update
} from '@apple/domain/types.ts'
import type { PlistValue } from '@signet/kernel'

export type AppIdFeatureUpdate = {
  readonly key: string
  readonly value: PlistValue
}

const CAPABILITY_FEATURES: Record<
  Exclude<CapabilityRequest['kind'], 'data-protection'>,
  { readonly key: string; readonly free: boolean } | undefined
> = {
  healthkit: { key: 'HK421J6T7P', free: true },
  homekit: { key: 'homeKit', free: true },
  'inter-app-audio': { key: 'IAD53UNK2F', free: true },
  'wireless-accessory-configuration': { key: 'WC421J6T7P', free: true },
  'push-notifications': { key: 'push', free: false },
  'associated-domains': { key: 'SKC3T5S89Y', free: false },
  siri: { key: 'SI015DKUHP', free: false },
  multipath: { key: 'MP49FN762P', free: false },
  'nfc-tag-reading': { key: 'NFCTRMAY17', free: false },
  hotspot: { key: 'HSC639VEI8', free: false },
  'access-wifi-information': { key: 'AWEQ28MY3E', free: false },
  'autofill-credential-provider': { key: 'CPEQ28MX4E', free: false },
  'game-center': { key: 'gameCenter', free: false },
  'group-activities': { key: 'GROUP_ACTIVITIES', free: false },
  'network-extensions': { key: 'NWEXT04537', free: false },
  'personal-vpn': { key: 'V66P55NK2I', free: false },
  classkit: { key: 'PKTJAN2017', free: false },
  'sign-in-with-apple': { key: 'APPLE_ID_AUTH', free: false },
  'wifi-aware': { key: 'WIFI_AWARE', free: false },
  'low-latency-hls': { key: 'COREMEDIA_HLS_LOW_LATENCY', free: false },
  'extended-virtual-addressing': {
    key: 'EXTENDED_VIRTUAL_ADDRESSING',
    free: false
  },
  'user-fonts': { key: 'FONT_INSTALLATION', free: false },
  'sustained-execution': undefined
}

const V1_CAPABILITY_IDS: Partial<
  Record<Exclude<CapabilityRequest['kind'], 'data-protection'>, string>
> = {
  'push-notifications': 'PUSH_NOTIFICATIONS',
  'associated-domains': 'ASSOCIATED_DOMAINS',
  siri: 'SIRIKIT',
  multipath: 'MULTIPATH',
  'nfc-tag-reading': 'NFC_TAG_READING',
  hotspot: 'HOT_SPOT',
  'access-wifi-information': 'ACCESS_WIFI_INFORMATION',
  'autofill-credential-provider': 'AUTOFILL_CREDENTIAL_PROVIDER',
  'game-center': 'GAME_CENTER',
  'group-activities': 'GROUP_ACTIVITIES',
  'network-extensions': 'NETWORK_EXTENSIONS',
  'personal-vpn': 'PERSONAL_VPN',
  classkit: 'CLASSKIT',
  'sign-in-with-apple': 'APPLE_ID_AUTH',
  'wifi-aware': 'WIFI_AWARE',
  'low-latency-hls': 'COREMEDIA_HLS_LOW_LATENCY',
  'extended-virtual-addressing': 'EXTENDED_VIRTUAL_ADDRESSING',
  'user-fonts': 'FONT_INSTALLATION'
}

const RELATIONSHIP_CAPABILITY_IDS: Partial<
  Record<Exclude<CapabilityRequest['kind'], 'data-protection'>, string>
> = {
  'sustained-execution': 'SUSTAINED_EXECUTION'
}

const DATA_PROTECTION_VALUES = {
  complete: 'complete',
  'unless-open': 'unlessopen',
  'until-first-auth': 'untilfirstauth'
} as const

/** Legacy `updateAppId` feature fields for declared free-team-compatible capabilities, deduplicated by feature. */
export const capabilityFeatureUpdates = (
  capabilities: readonly CapabilityRequest[] | undefined
): AppIdFeatureUpdate[] => {
  const updates = new Map<string, PlistValue>()

  for (const capability of capabilities ?? []) {
    if (capability.kind === 'data-protection') {
      updates.set('dataProtection', DATA_PROTECTION_VALUES[capability.level])
      continue
    }
    const feature = CAPABILITY_FEATURES[capability.kind]
    if (feature?.free) updates.set(feature.key, true)
  }

  return [...updates].map(([key, value]) => ({ key, value }))
}

/** Developer-services v1 capability writes for declared paid-team capabilities, deduplicated by capability. */
export const v1CapabilityUpdates = (
  capabilities: readonly CapabilityRequest[] | undefined,
  includePaid: boolean
): CapabilityV1Update[] => {
  if (!includePaid) return []
  const updates = new Map<string, CapabilityV1Update>()

  for (const capability of capabilities ?? []) {
    if (capability.kind === 'data-protection') continue
    const feature = CAPABILITY_FEATURES[capability.kind]
    const capabilityId = V1_CAPABILITY_IDS[capability.kind]
    if (feature && !feature.free && capabilityId)
      updates.set(capabilityId, {
        featureKey: feature.key,
        capabilityId,
        ...(capabilityId === 'APPLE_ID_AUTH'
          ? {
              settings: [
                {
                  key: 'APPLE_ID_AUTH_APP_CONSENT',
                  options: [{ key: 'PRIMARY_APP_CONSENT' }]
                }
              ]
            }
          : {})
      })
  }

  return [...updates.values()]
}

/** Developer Portal relationship-PATCH capability identifiers, deduplicated; Signet does not ordinary-POST them. */
export const relationshipCapabilityIds = (
  capabilities: readonly CapabilityRequest[] | undefined,
  includePaid: boolean
): string[] => {
  if (!includePaid) return []
  const ids = new Set<string>()

  for (const capability of capabilities ?? []) {
    if (capability.kind === 'data-protection') continue
    const capabilityId = RELATIONSHIP_CAPABILITY_IDS[capability.kind]
    if (capabilityId) ids.add(capabilityId)
  }

  return [...ids]
}

/** Apple's plist responses sometimes spell booleans as strings or numbers; compare without rewriting them. */
export const featureValueMatches = (
  actual: PlistValue | undefined,
  expected: PlistValue
): boolean => {
  if (expected === true)
    return (
      actual === true || actual === 'true' || actual === 1 || actual === '1'
    )
  if (expected === false)
    return (
      actual === false || actual === 'false' || actual === 0 || actual === '0'
    )

  return actual === expected
}
