// Permission and privacy facts an IPA declares, as exact Apple key names for maintainers and later UI disclosure.

import { BUNDLE_SUFFIXES } from '@signer/domain/bundle/constants.ts'
import { readFile } from '@signer/domain/bundle/tree.ts'
import type { BundleTree, CodeBundle } from '@signer/domain/bundle/types.ts'
import type { PlistLimits } from '@signer/domain/config.ts'
import { stringsOf } from '@signer/domain/dict.ts'
import type {
  IpaCapabilityDeclarations,
  IpaNestedPrivacyManifest,
  IpaPrivacyAccessedApi,
  IpaPrivacyCollectedData,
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
const PRIVACY_MANIFEST_BUNDLE_SUFFIXES = [
  ...BUNDLE_SUFFIXES.map(([ending]) => ending),
  '.bundle'
]

const sortedUnique = (values: readonly string[]): string[] =>
  [...new Set(values.filter((value) => value.length > 0))].sort()

const MAX_FACT_VALUE_CHARACTERS = 256
const MAX_FACT_VALUES = 64

const unsafeDisplayCharacter = (character: string): boolean => {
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

const FORMAT_OR_CONTROL_CHARACTER = /[\p{Cc}\p{Cf}]/u

const truncateDisplayText = (text: string, maximum: number): string => {
  const characters = Array.from(text)

  return characters.length > maximum
    ? `${characters.slice(0, maximum - 1).join('')}…`
    : text
}

/** Capability facts are hostile input too: invisible control/bidirectional characters are stripped. */
const sanitizeFactValue = (text: string): string | undefined => {
  const safe = Array.from(text)
    .filter((character) => !FORMAT_OR_CONTROL_CHARACTER.test(character))
    .join('')
    .trim()

  return safe || undefined
}

const normalizeFactValue = (text: string): string | undefined => {
  const safe = sanitizeFactValue(text)

  return safe ? truncateDisplayText(safe, MAX_FACT_VALUE_CHARACTERS) : undefined
}

export const completeFactValues = (values: readonly string[]): string[] =>
  sortedUnique(
    values
      .map(sanitizeFactValue)
      .filter((value): value is string => value !== undefined)
  )

export const normalizedFactValues = (values: readonly string[]): string[] =>
  sortedUnique(
    values
      .map(normalizeFactValue)
      .filter((value): value is string => value !== undefined)
  )

export const boundedFacts = (values: readonly string[]): string[] =>
  normalizedFactValues(values).slice(0, MAX_FACT_VALUES)

const privacyDicts = (value: PlistValue | undefined): PlistDict[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is PlistDict => isPlistDict(entry))
    : []

const privacyType = (entry: PlistDict, key: string): string | undefined => {
  const raw = stringAt(entry, key)

  return raw ? normalizeFactValue(raw) : undefined
}

/** Apple expects one entry per data type; malformed duplicates are merged conservatively so linkage/tracking is not hidden. */
const collectedDataOf = (
  value: PlistValue | undefined
): IpaPrivacyCollectedData[] => {
  const byType = new Map<
    string,
    { linked: boolean | null; tracking: boolean; purposes: string[] }
  >()

  for (const entry of privacyDicts(value)) {
    const type = privacyType(entry, 'NSPrivacyCollectedDataType')
    if (!type) continue

    const current = byType.get(type) ?? {
      linked: null,
      tracking: false,
      purposes: []
    }
    if (entry.NSPrivacyCollectedDataTypeLinked === true) current.linked = true
    if (
      entry.NSPrivacyCollectedDataTypeLinked === false &&
      current.linked !== true
    )
      current.linked = false
    current.tracking ||= entry.NSPrivacyCollectedDataTypeTracking === true
    current.purposes.push(
      ...stringsOf(entry.NSPrivacyCollectedDataTypePurposes)
    )
    byType.set(type, current)
  }

  return [...byType.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(0, MAX_FACT_VALUES)
    .map(([type, entry]) => ({
      type,
      linked: entry.linked,
      tracking: entry.tracking,
      purposes: boundedFacts(entry.purposes)
    }))
}

/** Apple expects one entry per API type; malformed duplicates are merged conservatively so no declared reason is hidden. */
const accessedApisOf = (
  value: PlistValue | undefined
): IpaPrivacyAccessedApi[] => {
  const byType = new Map<string, { reasons: string[] }>()

  for (const entry of privacyDicts(value)) {
    const type = privacyType(entry, 'NSPrivacyAccessedAPIType')
    if (!type) continue

    const current = byType.get(type) ?? { reasons: [] }
    current.reasons.push(...stringsOf(entry.NSPrivacyAccessedAPITypeReasons))
    byType.set(type, current)
  }

  return [...byType.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(0, MAX_FACT_VALUES)
    .map(([type, entry]) => ({
      type,
      reasons: boundedFacts(entry.reasons)
    }))
}

const requiredCapabilities = (value: PlistValue | undefined): string[] => {
  if (Array.isArray(value)) return boundedFacts(stringsOf(value))
  if (isPlistDict(value))
    return boundedFacts(
      Object.entries(value)
        .filter(([, required]) => required === true)
        .map(([name]) => name)
    )
  return []
}

const urlSchemes = (value: PlistValue | undefined): string[] =>
  Array.isArray(value)
    ? boundedFacts(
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
    exceptionDomains: boundedFacts(exceptions ? Object.keys(exceptions) : []),
    insecureExceptionDomains: boundedFacts(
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
  accessedApiTypes: [],
  collectedData: [],
  accessedApis: []
})

const privacyManifest = (
  tree: BundleTree,
  limits: PlistLimits,
  bundlePath = ''
): IpaPrivacyManifestSummary | undefined => {
  const bytes = readFile(
    tree,
    bundlePath ? `${bundlePath}/${PRIVACY_MANIFEST}` : PRIVACY_MANIFEST
  )
  if (!bytes) return undefined
  try {
    const value = parsePlist(bytes, limits)
    if (!isPlistDict(value)) return invalidPrivacyManifest()

    const collectedData = collectedDataOf(value.NSPrivacyCollectedDataTypes)
    const accessedApis = accessedApisOf(value.NSPrivacyAccessedAPITypes)

    return {
      valid: true,
      tracking: value.NSPrivacyTracking === true,
      trackingDomains: boundedFacts(stringsOf(value.NSPrivacyTrackingDomains)),
      collectedDataTypes: boundedFacts(
        collectedData.map((entry) => entry.type)
      ),
      accessedApiTypes: boundedFacts(accessedApis.map((entry) => entry.type)),
      collectedData,
      accessedApis
    }
  } catch {
    return invalidPrivacyManifest()
  }
}

const MAX_EXPLANATION_CHARACTERS = 500
const MAX_EXPLANATIONS_PER_PERMISSION = 4

/** Permission text is hostile input: strip bidirectional/control characters, collapse whitespace, and bound its size. */
const normalizeExplanation = (text: string): string | undefined => {
  const safe = Array.from(text)
    .filter((character) => !unsafeDisplayCharacter(character))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!safe) return undefined

  return truncateDisplayText(safe, MAX_EXPLANATION_CHARACTERS)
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

/** Privacy manifests in nested bundle directories, including resource-only frameworks and Swift Package resource bundles; paths are display-safe because IPA paths are hostile input too. */
const nestedPrivacyManifests = (
  tree: BundleTree,
  limits: PlistLimits
): IpaNestedPrivacyManifest[] => {
  const byPath = new Map<string, IpaNestedPrivacyManifest>()
  const suffix = `/${PRIVACY_MANIFEST}`

  for (const filePath of tree.keys()) {
    if (!filePath.endsWith(suffix)) continue
    const bundlePath = filePath.slice(0, -suffix.length)
    if (
      !PRIVACY_MANIFEST_BUNDLE_SUFFIXES.some((ending) =>
        bundlePath.endsWith(ending)
      )
    )
      continue

    const manifest = privacyManifest(tree, limits, bundlePath)
    const path = normalizeFactValue(bundlePath)
    if (!manifest || !path || byPath.has(path)) continue
    byPath.set(path, { ...manifest, path })
  }

  return [...byPath.values()]
    .sort((left, right) => left.path.localeCompare(right.path))
    .slice(0, MAX_FACT_VALUES)
}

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
    .slice(0, MAX_FACT_VALUES)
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
    backgroundModes: boundedFacts(stringsOf(info.UIBackgroundModes)),
    requiredDeviceCapabilities: requiredCapabilities(
      info.UIRequiredDeviceCapabilities
    ),
    bonjourServices: boundedFacts(stringsOf(info.NSBonjourServices)),
    externalAccessoryProtocols: boundedFacts(
      stringsOf(info.UISupportedExternalAccessoryProtocols)
    ),
    applicationQuerySchemes: boundedFacts(
      stringsOf(info.LSApplicationQueriesSchemes)
    ),
    urlSchemes: urlSchemes(info.CFBundleURLTypes),
    transportSecurity: transportSecurity(info.NSAppTransportSecurity),
    entitlementKeys: boundedFacts(
      entitlementDicts.flatMap((dict) => Object.keys(dict))
    ),
    activeEntitlementKeys: boundedFacts(
      entitlementDicts.flatMap((dict) =>
        Object.entries(dict)
          .filter(([, value]) => value !== false)
          .map(([key]) => key)
      )
    ),
    fileSharingEnabled: info.UIFileSharingEnabled === true,
    openingDocumentsInPlace: info.LSSupportsOpeningDocumentsInPlace === true,
    ...(manifest ? { privacyManifest: manifest } : {}),
    nestedPrivacyManifests: nestedPrivacyManifests(tree, limits)
  }
}
