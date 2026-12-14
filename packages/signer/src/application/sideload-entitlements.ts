// The entitlements a sideloaded executable is signed with: its own profile's, made concrete (signer-spec §8.2).

import { assignKey, stringsOf } from '@signer/domain/dict.ts'
import { concreteKeychainGroups } from '@signer/domain/entitlements/keychain-groups.ts'
import {
  APPLICATION_IDENTIFIER,
  KEYCHAIN_ACCESS_GROUPS
} from '@signer/domain/entitlements/names.ts'
import { isWildcard } from '@signer/domain/entitlements/pattern.ts'
import type { ProvisioningProfile } from '@signer/infrastructure/profile/profile.ts'
import {
  createDict,
  type Logger,
  type PlistDict,
  type PlistValue
} from '@signet/kernel'

const HEALTHKIT = 'com.apple.developer.healthkit'
const HEALTHKIT_BACKGROUND_DELIVERY =
  'com.apple.developer.healthkit.background-delivery'
const NETWORK_EXTENSIONS = 'com.apple.developer.networking.networkextension'
const NFC_FORMATS = 'com.apple.developer.nfc.readersession.formats'
const APPLE_SIGN_IN = 'com.apple.developer.applesignin'
const ASSOCIATED_DOMAINS = 'com.apple.developer.associated-domains'
const WIFI_AWARE = 'com.apple.developer.wifi-aware'
const USER_FONTS = 'com.apple.developer.user-fonts'
// Apple documents exactly these WiFi Aware operation strings.
const WIFI_AWARE_VALUES = new Set(['Publish', 'Subscribe'])
// Xcode's Fonts capability has exactly these consumer/provider operation strings.
const USER_FONTS_VALUES = new Set(['app-usage', 'system-installation'])
const INTERSECTED_ARRAY_ENTITLEMENTS = [
  NETWORK_EXTENSIONS,
  NFC_FORMATS,
  APPLE_SIGN_IN,
  ASSOCIATED_DOMAINS,
  WIFI_AWARE,
  USER_FONTS
]

type EntitlementsContext = {
  readonly bundleId: string
  readonly logger: Logger
}

/** Profile entitlements with a wildcard application-identifier made concrete for this bundle. */
const profileEntitlements = (
  profile: ProvisioningProfile,
  bundleId: string
): PlistDict =>
  createDict(
    Object.entries(profile.entitlements).map(([key, value]) =>
      key === APPLICATION_IDENTIFIER &&
      typeof value === 'string' &&
      isWildcard(value)
        ? [key, `${profile.teamId}.${bundleId}`]
        : [key, value]
    )
  )

/** The executable's own keychain groups under the new team, when the profile's wildcard allows them. */
const withConcreteKeychainGroups = (
  granted: PlistDict,
  original: PlistDict | undefined,
  teamId: string,
  context: EntitlementsContext
): PlistDict => {
  const keychain = concreteKeychainGroups(granted, original, teamId)
  if (!keychain) return granted
  if (keychain.dropped.length > 0) {
    context.logger.warn(
      'keychain access groups not allowed by the profile were dropped',
      {
        bundleId: context.bundleId,
        groups: keychain.dropped
      }
    )
  }
  return assignKey(granted, KEYCHAIN_ACCESS_GROUPS, [...keychain.groups])
}

/** A copy without `key`; object entries are already immutable-by-convention, so omit it by rebuilding. */
const deleteKey = (dict: PlistDict, key: string): PlistDict =>
  key in dict
    ? createDict(Object.entries(dict).filter(([name]) => name !== key))
    : dict

const grantedStrings = (value: PlistValue | undefined): string[] =>
  typeof value === 'string' ? [value] : stringsOf(value)

/** Array authority is least-privilege: keep only requested values the profile grants, where `*` grants any value. */
const withIntersectedArrayEntitlements = (
  granted: PlistDict,
  original: PlistDict | undefined
): PlistDict => {
  let entitlements = granted
  for (const key of INTERSECTED_ARRAY_ENTITLEMENTS) {
    if (!(key in entitlements)) continue
    const requested = [...new Set(stringsOf(original?.[key]))].filter(
      (value) =>
        (key !== WIFI_AWARE || WIFI_AWARE_VALUES.has(value)) &&
        (key !== USER_FONTS || USER_FONTS_VALUES.has(value))
    )
    const allowed = new Set(grantedStrings(entitlements[key]))
    const values = requested.filter(
      (value) => allowed.has(value) || allowed.has('*')
    )
    entitlements =
      values.length > 0
        ? assignKey(entitlements, key, values)
        : deleteKey(entitlements, key)
  }
  return entitlements
}

/** HealthKit background delivery has no separate portal capability. Preserve exactly boolean true only when the profile grants HealthKit itself. */
const withHealthKitBackgroundDelivery = (
  granted: PlistDict,
  original: PlistDict | undefined
): PlistDict =>
  original?.[HEALTHKIT_BACKGROUND_DELIVERY] === true &&
  granted[HEALTHKIT] === true
    ? assignKey(granted, HEALTHKIT_BACKGROUND_DELIVERY, true)
    : granted

/** Entitlements the executable had that the profile does not grant are dropped; say so. */
const warnDroppedEntitlements = (
  original: PlistDict | undefined,
  granted: PlistDict,
  context: EntitlementsContext
): void => {
  const dropped = original
    ? Object.keys(original).filter((key) => !(key in granted))
    : []
  if (dropped.length === 0) return
  context.logger.warn('entitlements not granted by the profile were dropped', {
    bundleId: context.bundleId,
    keys: dropped
  })
}

/** What to sign one executable with, given its profile and the entitlements it was signed with before. */
export const sideloadEntitlements = (
  profile: ProvisioningProfile,
  original: PlistDict | undefined,
  context: EntitlementsContext
): PlistDict => {
  const granted = profileEntitlements(profile, context.bundleId)
  const entitlements = withHealthKitBackgroundDelivery(
    withIntersectedArrayEntitlements(
      withConcreteKeychainGroups(granted, original, profile.teamId, context),
      original
    ),
    original
  )
  warnDroppedEntitlements(original, entitlements, context)
  return entitlements
}
