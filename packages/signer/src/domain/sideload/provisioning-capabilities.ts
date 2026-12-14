// The portal capabilities an executable asks for, normalized away from its arbitrary entitlement plist.

import { stringsOf } from '@signer/domain/dict.ts'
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
  ],
  ['com.apple.developer.siri', 'siri'],
  ['com.apple.developer.networking.multipath', 'multipath'],
  ['com.apple.developer.networking.HotspotConfiguration', 'hotspot'],
  ['com.apple.developer.networking.wifi-info', 'access-wifi-information'],
  [
    'com.apple.developer.authentication-services.autofill-credential-provider',
    'autofill-credential-provider'
  ],
  ['com.apple.developer.game-center', 'game-center'],
  ['com.apple.developer.coremedia.hls.low-latency', 'low-latency-hls'],
  [
    'com.apple.developer.kernel.extended-virtual-addressing',
    'extended-virtual-addressing'
  ],
  ['com.apple.developer.sustained-execution', 'sustained-execution'],
  ['com.apple.developer.group-session', 'group-activities']
])

const ARRAY_CAPABILITIES = new Map<
  string,
  Exclude<ProvisioningCapability['kind'], 'data-protection'>
>([
  ['com.apple.developer.associated-domains', 'associated-domains'],
  ['com.apple.developer.nfc.readersession.formats', 'nfc-tag-reading'],
  ['com.apple.developer.networking.networkextension', 'network-extensions'],
  ['com.apple.developer.networking.vpn.api', 'personal-vpn'],
  ['com.apple.developer.wifi-aware', 'wifi-aware'],
  ['com.apple.developer.user-fonts', 'user-fonts']
])

// Apple documents exactly these WiFi Aware operation strings; the entitlement must contain at least one.
const WIFI_AWARE_VALUES = new Set(['Publish', 'Subscribe'])
// Xcode's Fonts capability has exactly these consumer/provider operation strings.
const USER_FONTS_VALUES = new Set(['app-usage', 'system-installation'])

const ASSOCIATED_DOMAIN =
  /^(?:webcredentials|applinks|activitycontinuation|appclips):(?:\*\.)?(?:[A-Za-z0-9-]+\.)+[A-Za-z0-9-]+(?:\?mode=(?:developer|managed|developer\+managed))?$/

const DATA_PROTECTION_LEVELS = new Map<
  string,
  Extract<ProvisioningCapability, { kind: 'data-protection' }>['level']
>([
  ['NSFileProtectionComplete', 'complete'],
  ['NSFileProtectionCompleteUnlessOpen', 'unless-open'],
  ['NSFileProtectionCompleteUntilFirstUserAuthentication', 'until-first-auth']
])

const healthKitCapabilities = (
  entitlements: PlistDict
): readonly ProvisioningCapability[] => {
  const access = entitlements['com.apple.developer.healthkit.access']
  const declared =
    entitlements['com.apple.developer.healthkit'] === true ||
    entitlements['com.apple.developer.healthkit.background-delivery'] ===
      true ||
    (Array.isArray(access) && access.length > 0)

  return declared ? [{ kind: 'healthkit' }] : []
}

const booleanCapabilities = (
  entitlements: PlistDict
): readonly ProvisioningCapability[] =>
  [...BOOLEAN_CAPABILITIES]
    .filter(([key]) => entitlements[key] === true)
    .map(([, kind]) => ({ kind }))

const arrayCapabilities = (
  entitlements: PlistDict
): readonly ProvisioningCapability[] =>
  [...ARRAY_CAPABILITIES]
    .filter(([key, kind]) => {
      const strings = stringsOf(entitlements[key]).filter(
        (value) => value.length > 0
      )

      if (kind === 'associated-domains')
        return strings.some((value) => ASSOCIATED_DOMAIN.test(value))
      if (kind === 'wifi-aware')
        return strings.some((value) => WIFI_AWARE_VALUES.has(value))
      if (kind === 'user-fonts')
        return strings.some((value) => USER_FONTS_VALUES.has(value))
      return strings.length > 0
    })
    .map(([, kind]) => ({ kind }))

const environmentCapabilities = (
  entitlements: PlistDict
): readonly ProvisioningCapability[] => {
  const capabilities: ProvisioningCapability[] = []
  const appleSignIn = entitlements['com.apple.developer.applesignin']
  const pushEnvironment = entitlements['aps-environment']
  const classKitEnvironment =
    entitlements['com.apple.developer.ClassKit-environment']

  if (Array.isArray(appleSignIn) && appleSignIn.includes('Default'))
    capabilities.push({ kind: 'sign-in-with-apple' })
  if (pushEnvironment === 'development' || pushEnvironment === 'production')
    capabilities.push({ kind: 'push-notifications' })
  if (
    classKitEnvironment === 'development' ||
    classKitEnvironment === 'production'
  )
    capabilities.push({ kind: 'classkit' })

  return capabilities
}

const dataProtectionCapability = (
  entitlements: PlistDict
): readonly ProvisioningCapability[] => {
  const value = entitlements['com.apple.developer.default-data-protection']
  const level =
    typeof value === 'string' ? DATA_PROTECTION_LEVELS.get(value) : undefined

  return level ? [{ kind: 'data-protection', level }] : []
}

/** Capabilities with evidence-backed portal requests, in a stable order; account eligibility is applied during provisioning. */
export const provisioningCapabilities = (
  entitlements: PlistDict | undefined
): readonly ProvisioningCapability[] | undefined => {
  if (!entitlements) return undefined
  const capabilities = [
    ...healthKitCapabilities(entitlements),
    ...booleanCapabilities(entitlements),
    ...arrayCapabilities(entitlements),
    ...environmentCapabilities(entitlements),
    ...dataProtectionCapability(entitlements)
  ]

  return capabilities.length > 0 ? capabilities : undefined
}
