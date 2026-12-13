// The portal capabilities an executable asks for, normalized away from its arbitrary entitlement plist.

import type { ProvisioningCapability } from '@signer/domain/sideload/types.ts'
import type { PlistDict } from '@signet/kernel'

const BOOLEAN_CAPABILITIES = new Map<
  string,
  Exclude<ProvisioningCapability['kind'], 'data-protection'>
>([
  ['com.apple.developer.homekit', 'homekit'],
  ['inter-app-audio', 'inter-app-audio'],
  [
    'com.apple.external-accessory.wireless-configuration',
    'wireless-accessory-configuration'
  ]
])

const DATA_PROTECTION_LEVELS = new Map<
  string,
  Extract<ProvisioningCapability, { kind: 'data-protection' }>['level']
>([
  ['NSFileProtectionComplete', 'complete'],
  ['NSFileProtectionCompleteUnlessOpen', 'unless-open'],
  ['NSFileProtectionCompleteUntilFirstUserAuthentication', 'until-first-auth']
])

/** Capabilities Apple documents as available to free personal teams, in a stable order. */
export const provisioningCapabilities = (
  entitlements: PlistDict | undefined
): readonly ProvisioningCapability[] | undefined => {
  if (!entitlements) return undefined
  const capabilities: ProvisioningCapability[] = []

  // The portal's HealthKit feature also covers the access and background-delivery entitlement forms.
  const healthKitAccess = entitlements['com.apple.developer.healthkit.access']
  if (
    entitlements['com.apple.developer.healthkit'] === true ||
    entitlements['com.apple.developer.healthkit.background-delivery'] ===
      true ||
    (Array.isArray(healthKitAccess) && healthKitAccess.length > 0)
  )
    capabilities.push({ kind: 'healthkit' })

  for (const [key, kind] of BOOLEAN_CAPABILITIES)
    if (entitlements[key] === true) capabilities.push({ kind })

  const dataProtection =
    entitlements['com.apple.developer.default-data-protection']
  const level =
    typeof dataProtection === 'string'
      ? DATA_PROTECTION_LEVELS.get(dataProtection)
      : undefined
  if (level) capabilities.push({ kind: 'data-protection', level })

  return capabilities.length > 0 ? capabilities : undefined
}
