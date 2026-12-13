// Legacy App ID feature keys for capabilities Apple documents as available to free personal teams. The opaque keys
// are the same Xcode/developer-services keys used by AltSign, fastlane and Dadoum's apple-crates.

import type { CapabilityRequest } from '@apple/domain/types.ts'
import type { PlistValue } from '@signet/kernel'

export type AppIdFeatureUpdate = {
  readonly key: string
  readonly value: PlistValue
}

const BOOLEAN_FEATURES: Record<
  Exclude<CapabilityRequest['kind'], 'data-protection'>,
  string
> = {
  healthkit: 'HK421J6T7P',
  homekit: 'homeKit',
  'inter-app-audio': 'IAD53UNK2F',
  'wireless-accessory-configuration': 'WC421J6T7P'
}

const DATA_PROTECTION_VALUES = {
  complete: 'complete',
  'unless-open': 'unlessopen',
  'until-first-auth': 'untilfirstauth'
} as const

/** Legacy `updateAppId` feature fields for the capabilities an executable declares, deduplicated by feature. */
export const capabilityFeatureUpdates = (
  capabilities: readonly CapabilityRequest[] | undefined
): AppIdFeatureUpdate[] => {
  const updates = new Map<string, PlistValue>()

  for (const capability of capabilities ?? []) {
    if (capability.kind === 'data-protection') {
      updates.set('dataProtection', DATA_PROTECTION_VALUES[capability.level])
      continue
    }
    const feature = BOOLEAN_FEATURES[capability.kind]
    if (feature) updates.set(feature, true)
  }

  return [...updates].map(([key, value]) => ({ key, value }))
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
