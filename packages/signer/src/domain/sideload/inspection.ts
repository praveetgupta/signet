// What an IPA declares about its identity, read before any Apple call.

import { sha256 } from '@noble/hashes/sha2.js'

import {
  CF_BUNDLE_DISPLAY_NAME,
  CF_BUNDLE_NAME,
  CF_BUNDLE_SHORT_VERSION,
  MINIMUM_OS_VERSION,
  NS_EXTENSION,
  NS_EXTENSION_POINT_IDENTIFIER
} from '@signer/domain/bundle/info-keys.ts'
import { altAppGroupsOf } from '@signer/domain/bundle/info-plist.ts'
import { baseName } from '@signer/domain/bundle/tree.ts'
import type { CodeBundle } from '@signer/domain/bundle/types.ts'
import { stringsOf } from '@signer/domain/dict.ts'
import {
  APP_IDENTIFIER_PREFIX_VARIABLE,
  APPLICATION_GROUPS,
  APPLICATION_IDENTIFIER,
  GROUP_ACTIVITIES,
  INCREASED_DEBUGGING_MEMORY_LIMIT,
  INCREASED_MEMORY_LIMIT,
  KEYCHAIN_ACCESS_GROUPS,
  SUSTAINED_EXECUTION,
  TEAM_ID_PREFIX,
  TEAM_IDENTIFIER
} from '@signer/domain/entitlements/names.ts'
import { isVersionAtLeast } from '@signer/domain/macho/version.ts'
import {
  completeFactValues,
  normalizedFactValues
} from '@signer/domain/sideload/capability-declarations.ts'
import { deviceFamiliesOf } from '@signer/domain/sideload/device-families.ts'
import { provisioningCapabilities } from '@signer/domain/sideload/provisioning-capabilities.ts'
import type {
  InspectedApp,
  InspectedBundle,
  IpaEntitlementValueFact,
  IpaInspection,
  NestedBundleKind
} from '@signer/domain/sideload/types.ts'
import {
  compact,
  isPlistDict,
  type PlistDict,
  stringAt,
  toHex,
  utf8Encode
} from '@signet/kernel'

/** What the user sees: display name, else bundle name, else the executable's name. */
const bundleName = (bundle: CodeBundle): string =>
  stringAt(bundle.infoPlist, CF_BUNDLE_DISPLAY_NAME) ??
  stringAt(bundle.infoPlist, CF_BUNDLE_NAME) ??
  baseName(bundle.executable)

export const isNestedProvisioned = (
  bundle: CodeBundle
): bundle is CodeBundle & { readonly kind: NestedBundleKind } =>
  bundle.kind === 'appex' || bundle.kind === 'watch-app'

const higherVersion = (
  first: string | undefined,
  second: string | undefined
): string | undefined => {
  if (first === undefined) return second
  if (second === undefined) return first

  return isVersionAtLeast(first, second) ? first : second
}

const STRICT_BOOLEAN_ENTITLEMENTS = new Set([
  INCREASED_MEMORY_LIMIT,
  INCREASED_DEBUGGING_MEMORY_LIMIT,
  SUSTAINED_EXECUTION,
  GROUP_ACTIVITIES
])

export const activeEntitlementKeys = (
  entitlements: PlistDict | undefined
): readonly string[] | undefined =>
  entitlements
    ? Object.entries(entitlements)
        .filter(
          ([key, value]) =>
            value !== false &&
            (!STRICT_BOOLEAN_ENTITLEMENTS.has(key) || value === true)
        )
        .map(([key]) => key)
        .sort()
    : undefined

const entitlementStringValues = (value: unknown): readonly string[] => {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return stringsOf(value)

  return []
}

const ENTITLEMENT_VALUE_DISPLAY_LIMIT = 64

const digestFactValues = (values: readonly string[]): string => {
  const hash = sha256.create()
  for (const value of values) {
    const bytes = utf8Encode(value)
    hash.update(utf8Encode(`${bytes.byteLength}:`))
    hash.update(bytes)
  }

  return toHex(hash.digest())
}

/** Review the team-scoped suffix, not the upstream signing team Signet replaces; preserve distinct foreign prefixes. */
const TEAM_VALUE_PLACEHOLDER = '<team-id>'
const TEAM_PREFIXED_KEYS = new Set([
  KEYCHAIN_ACCESS_GROUPS,
  'com.apple.developer.ubiquity-kvstore-identifier'
])

const teamPrefixOf = (value: string): string | undefined =>
  TEAM_ID_PREFIX.exec(value)?.[1]

const normalizationTeamPrefix = (
  key: string,
  values: readonly string[],
  teamId: string | undefined
): string | undefined => {
  if (teamId) return teamId
  if (!TEAM_PREFIXED_KEYS.has(key)) return undefined
  const prefixes = new Set(
    values
      .map(teamPrefixOf)
      .filter((prefix): prefix is string => prefix !== undefined)
  )
  if (prefixes.size !== 1) return undefined

  return [...prefixes][0]
}

const withoutTeamPrefix = (
  value: string,
  teamPrefix: string | undefined
): string => {
  if (value.startsWith(APP_IDENTIFIER_PREFIX_VARIABLE))
    return `${TEAM_VALUE_PLACEHOLDER}.${value.slice(APP_IDENTIFIER_PREFIX_VARIABLE.length)}`
  if (!teamPrefix || !value.startsWith(`${teamPrefix}.`)) return value

  return `${TEAM_VALUE_PLACEHOLDER}${value.slice(teamPrefix.length)}`
}

const entitlementValueFact = (
  key: string,
  value: unknown,
  teamId: string | undefined
): IpaEntitlementValueFact => {
  const originalValues = entitlementStringValues(value)
  const teamPrefix = normalizationTeamPrefix(key, originalValues, teamId)
  const rawValues = originalValues.map((item) =>
    withoutTeamPrefix(item, teamPrefix)
  )
  const complete = completeFactValues(rawValues)
  const display = normalizedFactValues(rawValues)
  const displaySet = new Set(display)
  const lossy =
    complete.length !== display.length ||
    complete.some((value) => !displaySet.has(value))
  const truncated = display.length > ENTITLEMENT_VALUE_DISPLAY_LIMIT || lossy

  return {
    key,
    values: display.slice(0, ENTITLEMENT_VALUE_DISPLAY_LIMIT),
    ...(truncated
      ? {
          valueCount: complete.length,
          valuesSha256: digestFactValues(complete)
        }
      : {})
  }
}

const compareEntitlementValueFacts = (
  left: IpaEntitlementValueFact,
  right: IpaEntitlementValueFact
): number => {
  if (left.key < right.key) return -1
  if (left.key > right.key) return 1

  return 0
}

const entitlementTeamId = (entitlements: PlistDict): string | undefined => {
  const teamId = entitlements[TEAM_IDENTIFIER]
  if (typeof teamId === 'string' && teamId) return teamId
  const applicationIdentifier = entitlements[APPLICATION_IDENTIFIER]
  if (typeof applicationIdentifier !== 'string') return undefined

  return applicationIdentifier.split('.')[0] || undefined
}

const entitlementValues = (
  entitlements: PlistDict | undefined
): readonly IpaEntitlementValueFact[] | undefined => {
  if (!entitlements) return undefined
  const teamId = entitlementTeamId(entitlements)
  const facts = Object.entries(entitlements)
    .filter(([key, value]) => {
      if (key === APPLICATION_IDENTIFIER || key === TEAM_IDENTIFIER)
        return false

      return value !== false && entitlementStringValues(value).length > 0
    })
    .map(([key, value]) => entitlementValueFact(key, value, teamId))
    .sort(compareEntitlementValueFacts)

  return facts.length > 0 ? facts : undefined
}

export const inspectedApp = (
  bundle: CodeBundle,
  path: string,
  architectures: readonly string[],
  deploymentTarget?: string,
  entitlements?: PlistDict
): InspectedApp => {
  const plistMinimum = stringAt(bundle.infoPlist, MINIMUM_OS_VERSION)

  return compact({
    path,
    identifier: bundle.identifier,
    name: bundleName(bundle),
    version: stringAt(bundle.infoPlist, CF_BUNDLE_SHORT_VERSION),
    minimumOSVersion: higherVersion(plistMinimum, deploymentTarget),
    deviceFamilies: deviceFamiliesOf(bundle.infoPlist),
    architectures,
    activeEntitlementKeys: activeEntitlementKeys(entitlements),
    entitlementValues: entitlementValues(entitlements),
    capabilities: provisioningCapabilities(entitlements)
  })
}

const extensionPointOf = (bundle: CodeBundle): string | undefined => {
  const extension = bundle.infoPlist[NS_EXTENSION]
  if (!isPlistDict(extension)) return undefined

  return stringAt(extension, NS_EXTENSION_POINT_IDENTIFIER)
}

export const inspectedBundle = (
  bundle: CodeBundle & { readonly kind: NestedBundleKind },
  entitlements?: PlistDict
): InspectedBundle =>
  compact({
    path: bundle.path,
    kind: bundle.kind,
    identifier: bundle.identifier,
    name: bundleName(bundle),
    activeEntitlementKeys: activeEntitlementKeys(entitlements),
    entitlementValues: entitlementValues(entitlements),
    capabilities: provisioningCapabilities(entitlements),
    extensionPoint: extensionPointOf(bundle)
  })

/** The groups the main app declares, in its entitlements and its Info.plist. */
export const declaredGroups = (
  main: CodeBundle,
  entitlements: PlistDict | undefined
): Pick<
  IpaInspection,
  'appGroups' | 'keychainAccessGroups' | 'altAppGroups'
> => ({
  appGroups: stringsOf(entitlements?.[APPLICATION_GROUPS]),
  keychainAccessGroups: stringsOf(entitlements?.[KEYCHAIN_ACCESS_GROUPS]),
  altAppGroups: altAppGroupsOf(main.infoPlist)
})
