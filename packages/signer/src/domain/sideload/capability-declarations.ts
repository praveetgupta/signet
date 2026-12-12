// Permission and privacy facts an IPA declares, as exact Apple key names for maintainers and later UI disclosure.

import { readFile } from '@signer/domain/bundle/tree.ts'
import type { BundleTree, CodeBundle } from '@signer/domain/bundle/types.ts'
import type { PlistLimits } from '@signer/domain/config.ts'
import { stringsOf } from '@signer/domain/dict.ts'
import type {
  IpaCapabilityDeclarations,
  IpaPrivacyManifestSummary,
  IpaTransportSecurity,
  IpaUsageDescription
} from '@signer/domain/sideload/types.ts'
import {
  isPlistDict,
  type PlistDict,
  type PlistValue,
  parsePlist,
  stringAt
} from '@signet/kernel'

const PRIVACY_MANIFEST = 'PrivacyInfo.xcprivacy'

const sortedUnique = (values: readonly string[]): string[] =>
  [...new Set(values.filter((value) => value.length > 0))].sort()

const stringsInDicts = (
  value: PlistValue | undefined,
  key: string
): string[] =>
  Array.isArray(value)
    ? value.flatMap((entry) => {
        if (!isPlistDict(entry)) return []

        const text = stringAt(entry, key)

        return text ? [text] : []
      })
    : []

const requiredCapabilities = (value: PlistValue | undefined): string[] => {
  if (Array.isArray(value)) return sortedUnique(stringsOf(value))
  if (isPlistDict(value))
    return sortedUnique(
      Object.entries(value)
        .filter(([, required]) => required === true)
        .map(([name]) => name)
    )
  return []
}

const urlSchemes = (value: PlistValue | undefined): string[] =>
  Array.isArray(value)
    ? sortedUnique(
        value.flatMap((entry) =>
          isPlistDict(entry) ? stringsOf(entry.CFBundleURLSchemes) : []
        )
      )
    : []

const transportSecurity = (
  value: PlistValue | undefined
): IpaTransportSecurity => {
  const ats = isPlistDict(value) ? value : {}
  const exceptions = isPlistDict(ats.NSExceptionDomains)
    ? ats.NSExceptionDomains
    : undefined

  return {
    allowsArbitraryLoads: ats.NSAllowsArbitraryLoads === true,
    // Apple's documented media key is `ForMedia`, not the similar `InMedia` spelling.
    allowsArbitraryLoadsForMedia: ats.NSAllowsArbitraryLoadsForMedia === true,
    allowsArbitraryLoadsInWebContent:
      ats.NSAllowsArbitraryLoadsInWebContent === true,
    allowsLocalNetworking: ats.NSAllowsLocalNetworking === true,
    exceptionDomains: sortedUnique(exceptions ? Object.keys(exceptions) : []),
    insecureExceptionDomains: sortedUnique(
      exceptions
        ? Object.entries(exceptions)
            .filter(
              ([, exception]) =>
                isPlistDict(exception) &&
                exception.NSExceptionAllowsInsecureHTTPLoads === true
            )
            .map(([domain]) => domain)
        : []
    )
  }
}

const invalidPrivacyManifest = (): IpaPrivacyManifestSummary => ({
  valid: false,
  tracking: false,
  trackingDomains: [],
  collectedDataTypes: [],
  accessedApiTypes: []
})

const privacyManifest = (
  tree: BundleTree,
  limits: PlistLimits
): IpaPrivacyManifestSummary | undefined => {
  const bytes = readFile(tree, PRIVACY_MANIFEST)
  if (!bytes) return undefined
  try {
    const value = parsePlist(bytes, limits)
    if (!isPlistDict(value)) return invalidPrivacyManifest()

    return {
      valid: true,
      tracking: value.NSPrivacyTracking === true,
      trackingDomains: sortedUnique(stringsOf(value.NSPrivacyTrackingDomains)),
      collectedDataTypes: sortedUnique(
        stringsInDicts(
          value.NSPrivacyCollectedDataTypes,
          'NSPrivacyCollectedDataType'
        )
      ),
      accessedApiTypes: sortedUnique(
        stringsInDicts(
          value.NSPrivacyAccessedAPITypes,
          'NSPrivacyAccessedAPIType'
        )
      )
    }
  } catch {
    return invalidPrivacyManifest()
  }
}

const MAX_EXPLANATION_CHARACTERS = 500
const MAX_EXPLANATIONS_PER_PERMISSION = 4

const unsafeExplanationCharacter = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0

  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  )
}

/** Permission text is hostile input: strip bidirectional/control characters, collapse whitespace, and bound its size. */
const normalizeExplanation = (text: string): string | undefined => {
  const safe = Array.from(text)
    .filter((character) => !unsafeExplanationCharacter(character))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!safe) return undefined

  const characters = Array.from(safe)

  return characters.length > MAX_EXPLANATION_CHARACTERS
    ? `${characters.slice(0, MAX_EXPLANATION_CHARACTERS - 1).join('')}…`
    : safe
}

const explanationStrings = (value: PlistValue | undefined): string[] => {
  if (typeof value === 'string') return [value]
  if (!isPlistDict(value)) return []

  return Object.keys(value)
    .sort()
    .map((key) => value[key])
    .filter((entry): entry is string => typeof entry === 'string')
}

const explanationsOf = (value: PlistValue | undefined): string[] =>
  [
    ...new Set(
      explanationStrings(value)
        .map(normalizeExplanation)
        .filter((text): text is string => text !== undefined)
    )
  ].slice(0, MAX_EXPLANATIONS_PER_PERMISSION)

const USAGE_DESCRIPTION_KEY = /^NS[A-Za-z0-9]*UsageDescription[A-Za-z0-9]*$/
const MAX_USAGE_DESCRIPTION_KEY_LENGTH = 128

const isUsageDescriptionKey = (key: string): boolean =>
  key.length <= MAX_USAGE_DESCRIPTION_KEY_LENGTH &&
  USAGE_DESCRIPTION_KEY.test(key)

/** Permission declarations across the main app and provisioned nested bundles, merged by their exact Apple key. */
const usageDescriptions = (
  main: CodeBundle,
  nested: readonly CodeBundle[]
): IpaUsageDescription[] => {
  const byKey = new Map<string, string[]>()
  for (const bundle of [main, ...nested]) {
    for (const [key, value] of Object.entries(bundle.infoPlist)) {
      if (!isUsageDescriptionKey(key)) continue
      byKey.set(key, [...(byKey.get(key) ?? []), ...explanationsOf(value)])
    }
  }

  return [...byKey.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, explanations]) => ({
      key,
      explanations: [...new Set(explanations)].slice(
        0,
        MAX_EXPLANATIONS_PER_PERMISSION
      )
    }))
}

/** Reads only stable summary data from the app's and provisioned nested bundles' Info.plist data, the executables' entitlements and the root privacy manifest. */
export const capabilityDeclarations = (
  main: CodeBundle,
  nested: readonly CodeBundle[],
  entitlements: readonly (PlistDict | undefined)[],
  tree: BundleTree,
  limits: PlistLimits
): IpaCapabilityDeclarations => {
  const info = main.infoPlist
  const manifest = privacyManifest(tree, limits)
  const entitlementDicts = entitlements.filter(
    (dict): dict is PlistDict => dict !== undefined
  )

  return {
    usageDescriptions: usageDescriptions(main, nested),
    backgroundModes: sortedUnique(stringsOf(info.UIBackgroundModes)),
    requiredDeviceCapabilities: requiredCapabilities(
      info.UIRequiredDeviceCapabilities
    ),
    bonjourServices: sortedUnique(stringsOf(info.NSBonjourServices)),
    externalAccessoryProtocols: sortedUnique(
      stringsOf(info.UISupportedExternalAccessoryProtocols)
    ),
    applicationQuerySchemes: sortedUnique(
      stringsOf(info.LSApplicationQueriesSchemes)
    ),
    urlSchemes: urlSchemes(info.CFBundleURLTypes),
    transportSecurity: transportSecurity(info.NSAppTransportSecurity),
    entitlementKeys: sortedUnique(
      entitlementDicts.flatMap((dict) => Object.keys(dict))
    ),
    activeEntitlementKeys: sortedUnique(
      entitlementDicts.flatMap((dict) =>
        Object.entries(dict)
          .filter(([, value]) => value !== false)
          .map(([key]) => key)
      )
    ),
    fileSharingEnabled: info.UIFileSharingEnabled === true,
    openingDocumentsInPlace: info.LSSupportsOpeningDocumentsInPlace === true,
    ...(manifest ? { privacyManifest: manifest } : {})
  }
}
