// Reviewed capability baselines for audited catalog channels. Rolling GitHub releases must be allowed to
// change their version and bytes for security fixes, but not silently change what they ask Apple or the user for.
// Pinned checksum releases cannot change bytes, so a baseline also freezes their reviewed facts and lets the audit
// skip downloading artifacts it has already inspected.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import type { CatalogApp, Channel, Manifest } from '@signet/catalog'
import { recommendedChannel } from '@signet/catalog'
import type {
  InspectedBundle,
  IpaInspection,
  IpaPrivacyManifestSummary,
  ProvisioningCapability
} from '@signet/signer'

import type { CapabilityBaselineFile, JsonObject, JsonValue } from './types.ts'

const CHANNELS = ['stable', 'nightly'] as const

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isJsonPrimitive = (
  value: unknown
): value is string | number | boolean | null =>
  value === null ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean'

const stableStringify = (value: JsonValue): string => JSON.stringify(value)

const compareStrings = (left: string, right: string): number => {
  if (left < right) return -1
  if (left > right) return 1

  return 0
}

/** Canonical, compact JSON: object keys and set-like arrays are sorted, and empty objects/arrays are omitted. */
const canonicalJson = (value: unknown): JsonValue | undefined => {
  if (isJsonPrimitive(value)) return value
  if (Array.isArray(value)) {
    const items = value
      .map((item) => canonicalJson(item))
      .filter((item): item is JsonValue => item !== undefined)
    if (items.length === 0) return undefined

    return items.sort((left, right) =>
      compareStrings(stableStringify(left), stableStringify(right))
    )
  }
  if (!isObject(value)) return undefined
  const entries = Object.keys(value)
    .sort()
    .flatMap((key) => {
      const item = canonicalJson(value[key])

      return item === undefined ? [] : [[key, item] as const]
    })
  if (entries.length === 0) return undefined

  return Object.fromEntries(entries)
}

const canonicalRoot = (value: unknown): JsonObject =>
  (canonicalJson(value) ?? {}) as JsonObject

const sortedStrings = (values: readonly string[]): readonly string[] =>
  [...values].sort(compareStrings)

const entitlementFacts = (values: readonly string[] | undefined): JsonValue =>
  values === undefined ? 'unreadable' : sortedStrings(values)

const capabilityFacts = (
  capabilities: readonly ProvisioningCapability[] | undefined,
  entitlementKeys: readonly string[] | undefined
): JsonValue => {
  if (capabilities !== undefined) return canonicalJson(capabilities) ?? []

  return entitlementKeys === undefined ? 'unreadable' : []
}

const privacyFacts = (
  manifest: IpaPrivacyManifestSummary | undefined,
  path?: string
): JsonValue => {
  if (!manifest) return 'none'

  return canonicalRoot({
    ...(path ? { path } : {}),
    present: true,
    valid: manifest.valid,
    tracking: manifest.tracking,
    trackingDomains: manifest.trackingDomains,
    collectedDataTypes: manifest.collectedDataTypes,
    accessedApiTypes: manifest.accessedApiTypes,
    collectedData: manifest.collectedData,
    accessedApis: manifest.accessedApis
  })
}

const nestedBundleFacts = (bundle: InspectedBundle): JsonObject =>
  canonicalRoot({
    path: bundle.path,
    kind: bundle.kind,
    identifier: bundle.identifier,
    extensionPoint: bundle.extensionPoint,
    entitlements: entitlementFacts(bundle.activeEntitlementKeys),
    entitlementValues: bundle.entitlementValues,
    capabilities: capabilityFacts(
      bundle.capabilities,
      bundle.activeEntitlementKeys
    )
  })

/** The provisioning, privacy and capability facts whose drift requires maintainer review; deliberately not the version. */
export const capabilityBaselineFacts = (
  inspection: IpaInspection
): JsonObject => {
  const capabilities = inspection.capabilities

  return canonicalRoot({
    bundleId: inspection.app.identifier,
    minimumIos: inspection.app.minimumOSVersion,
    deviceFamilies: inspection.app.deviceFamilies,
    architectures: inspection.app.architectures,
    groups: {
      app: sortedStrings(inspection.appGroups),
      alt: sortedStrings(inspection.altAppGroups)
    },
    main: {
      entitlements: entitlementFacts(inspection.app.activeEntitlementKeys),
      entitlementValues: inspection.app.entitlementValues,
      capabilities: capabilityFacts(
        inspection.app.capabilities,
        inspection.app.activeEntitlementKeys
      )
    },
    nested: inspection.nested.map(nestedBundleFacts),
    declarations: {
      permissions: sortedStrings(
        capabilities.usageDescriptions.map((permission) => permission.key)
      ),
      background: capabilities.backgroundModes,
      required: capabilities.requiredDeviceCapabilities,
      bonjour: capabilities.bonjourServices,
      accessory: capabilities.externalAccessoryProtocols,
      queries: capabilities.applicationQuerySchemes,
      urlSchemes: capabilities.urlSchemes,
      transport: {
        allowsArbitraryLoads:
          capabilities.transportSecurity.allowsArbitraryLoads,
        allowsArbitraryLoadsForMedia:
          capabilities.transportSecurity.allowsArbitraryLoadsForMedia,
        allowsArbitraryLoadsInWebContent:
          capabilities.transportSecurity.allowsArbitraryLoadsInWebContent,
        allowsLocalNetworking:
          capabilities.transportSecurity.allowsLocalNetworking,
        exceptionDomains: capabilities.transportSecurity.exceptionDomains,
        insecureExceptionDomains:
          capabilities.transportSecurity.insecureExceptionDomains
      },
      fileSharingEnabled: capabilities.fileSharingEnabled,
      openingDocumentsInPlace: capabilities.openingDocumentsInPlace,
      privacyManifest: privacyFacts(capabilities.privacyManifest),
      nestedPrivacyManifests: capabilities.nestedPrivacyManifests.map(
        (manifest) => privacyFacts(manifest, manifest.path)
      )
    }
  })
}

/** Whether serialized facts contain an unreadable capability/entitlement marker rather than reviewable data. */
export const containsUnreadableFacts = (value: unknown): boolean => {
  if (value === 'unreadable') return true
  if (Array.isArray(value)) return value.some(containsUnreadableFacts)
  if (typeof value === 'object' && value !== null)
    return Object.values(value).some(containsUnreadableFacts)

  return false
}

/** Channels whose exact artifact is not pinned in the catalog and therefore need a reviewed capability baseline. */
export const mutableBaselineChannels = (app: CatalogApp): readonly Channel[] =>
  CHANNELS.filter((channel) => {
    const release = app.channels[channel]

    return release !== undefined && !release.sha256
  })

/** The release channels the audit must inspect: the user-recommended one plus every mutable channel. */
export const auditChannels = (app: CatalogApp): readonly Channel[] => [
  ...new Set([recommendedChannel(app), ...mutableBaselineChannels(app)])
]

/** The channels that carry a reviewed capability baseline: every channel the audit inspects. */
export const baselineChannels = (app: CatalogApp): readonly Channel[] =>
  auditChannels(app)

const display = (value: JsonValue): string => {
  const text = stableStringify(value)

  return text.length > 180 ? `${text.slice(0, 177)}…` : text
}

const identityOf = (value: JsonValue): string | undefined => {
  if (!isObject(value)) return undefined
  for (const key of ['path', 'key', 'type', 'kind']) {
    const identity = value[key]
    if (typeof identity === 'string') return identity
  }

  return undefined
}

const identityMap = (
  values: readonly JsonValue[]
): ReadonlyMap<string, JsonValue> | undefined => {
  const map = new Map<string, JsonValue>()
  for (const value of values) {
    const identity = identityOf(value)
    if (!identity || map.has(identity)) return undefined
    map.set(identity, value)
  }

  return map
}

const diffValue = (
  path: string,
  before: JsonValue | undefined,
  after: JsonValue | undefined,
  lines: string[]
): void => {
  if (before === undefined && after === undefined) return
  if (before === undefined && after !== undefined) {
    lines.push(`+ ${path}: ${display(after)}`)
    return
  }
  if (after === undefined && before !== undefined) {
    lines.push(`- ${path}: ${display(before)}`)
    return
  }
  if (before === undefined || after === undefined) return
  if (stableStringify(before) === stableStringify(after)) return

  if (isObject(before) && isObject(after)) {
    const keys = [
      ...new Set([...Object.keys(before), ...Object.keys(after)])
    ].sort()
    for (const key of keys)
      diffValue(
        `${path}.${key}`,
        before[key] as JsonValue | undefined,
        after[key] as JsonValue | undefined,
        lines
      )
    return
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    diffArray(path, before, after, lines)
    return
  }

  lines.push(`~ ${path}: ${display(before)} -> ${display(after)}`)
}

const diffArray = (
  path: string,
  before: readonly JsonValue[],
  after: readonly JsonValue[],
  lines: string[]
): void => {
  const beforeById = identityMap(before)
  const afterById = identityMap(after)
  if (beforeById && afterById) {
    const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort()
    for (const id of ids) {
      const oldValue = beforeById.get(id)
      const newValue = afterById.get(id)
      if (oldValue !== undefined && newValue !== undefined) {
        diffValue(`${path}[${JSON.stringify(id)}]`, oldValue, newValue, lines)
      } else if (oldValue !== undefined) {
        lines.push(`- ${path}[${JSON.stringify(id)}]: ${display(oldValue)}`)
      } else if (newValue !== undefined) {
        lines.push(`+ ${path}[${JSON.stringify(id)}]: ${display(newValue)}`)
      }
    }
    return
  }

  const remaining = [...after]
  for (const oldValue of before) {
    const index = remaining.findIndex(
      (newValue) => stableStringify(newValue) === stableStringify(oldValue)
    )
    if (index >= 0) remaining.splice(index, 1)
    else lines.push(`- ${path}: ${display(oldValue)}`)
  }
  for (const newValue of remaining)
    lines.push(`+ ${path}: ${display(newValue)}`)
}

/** Human-actionable differences between two canonical fact documents. */
export const diffCapabilityFacts = (
  before: unknown,
  after: unknown
): readonly string[] => {
  const lines: string[] = []
  diffValue('facts', canonicalRoot(before), canonicalRoot(after), lines)

  return lines
}

const isBaselineChannel = (
  app: CatalogApp | undefined,
  channel: string
): boolean =>
  app !== undefined &&
  CHANNELS.some((candidate) => candidate === channel) &&
  baselineChannels(app).includes(channel as Channel)

const versionNumber = (version: string): number =>
  version
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
    .reduce((packed, part) => packed * 1000 + part, 0)

const stringFact = (facts: JsonObject, key: string): string | undefined => {
  const value = facts[key]

  return typeof value === 'string' ? value : undefined
}

/** Whether a reviewed exact-artifact baseline still satisfies the catalog's byte-level identity requirements. */
export const baselineCatalogProblems = (
  app: CatalogApp,
  baseline: { readonly facts: JsonValue }
): readonly string[] => {
  if (!isObject(baseline.facts)) return ['baseline facts are not an object']
  const facts = baseline.facts
  const problems: string[] = []
  const bundleId = stringFact(facts, 'bundleId')
  if (bundleId !== app.bundleId)
    problems.push(
      `bundle id catalog=${app.bundleId} baseline=${bundleId ?? 'missing'}`
    )

  const catalogMinimum = app.minimumIos
  const actualMinimum = stringFact(facts, 'minimumIos')
  if (!actualMinimum) problems.push('baseline MinimumOSVersion missing')
  if (
    catalogMinimum &&
    actualMinimum &&
    versionNumber(catalogMinimum) < versionNumber(actualMinimum)
  )
    problems.push(
      `minimum iOS catalog=${catalogMinimum} baseline=${actualMinimum}`
    )

  const architectures = facts.architectures
  if (
    !Array.isArray(architectures) ||
    !architectures.some((architecture) => architecture === 'arm64')
  )
    problems.push('baseline architectures lack arm64')

  return problems
}

/** Missing or stale baseline coverage for the catalog's audited channels. */
export const baselineCoverageProblems = (
  manifest: Manifest,
  baselines: CapabilityBaselineFile
): readonly string[] => {
  const problems: string[] = []
  const apps = new Map(manifest.apps.map((app) => [app.id, app]))
  for (const app of manifest.apps)
    for (const channel of baselineChannels(app))
      if (!baselines.apps[app.id]?.[channel])
        problems.push(
          `${app.id} ${channel}: missing reviewed capability baseline`
        )

  for (const [appId, channels] of Object.entries(baselines.apps))
    for (const channel of Object.keys(channels))
      if (!isBaselineChannel(apps.get(appId), channel))
        problems.push(
          `${appId} ${channel}: baseline does not belong to an audited catalog channel`
        )

  return problems
}

const validateEntry = (
  appId: string,
  channel: string,
  value: unknown
): void => {
  if (!isObject(value) || typeof value.reviewedAt !== 'string')
    throw new Error(`invalid capability baseline for ${appId} ${channel}`)
  if (
    value.reviewedVersion !== undefined &&
    typeof value.reviewedVersion !== 'string'
  )
    throw new Error(`invalid reviewed version for ${appId} ${channel}`)
  if (
    value.reviewedSha256 !== undefined &&
    (typeof value.reviewedSha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value.reviewedSha256))
  )
    throw new Error(`invalid reviewed SHA-256 for ${appId} ${channel}`)
  if (!isObject(value.facts))
    throw new Error(`invalid capability facts for ${appId} ${channel}`)
}

/** Reads the baseline file and rejects malformed shape before any large download starts. */
export const readCapabilityBaselines = async (
  path: string
): Promise<CapabilityBaselineFile> => {
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))
  if (!isObject(parsed) || parsed.version !== 1 || !isObject(parsed.apps))
    throw new Error('invalid capability baseline file')
  for (const [appId, channels] of Object.entries(parsed.apps)) {
    if (!isObject(channels))
      throw new Error(`invalid capability baselines for ${appId}`)
    for (const [channel, entry] of Object.entries(channels))
      validateEntry(appId, channel, entry)
  }

  return parsed as CapabilityBaselineFile
}

/** Deterministic serialized form, with apps and channels sorted so review diffs stay small. */
export const serializeCapabilityBaselines = (
  baselines: CapabilityBaselineFile
): string => {
  const apps = Object.fromEntries(
    Object.keys(baselines.apps)
      .sort()
      .map((appId) => {
        const channels = baselines.apps[appId] ?? {}
        const sortedChannels = Object.fromEntries(
          CHANNELS.filter((channel) => channels[channel] !== undefined).map(
            (channel) => [channel, channels[channel]]
          )
        )

        return [appId, sortedChannels]
      })
  )

  return `${JSON.stringify({ version: 1, apps }, null, 2)}\n`
}

export const capabilityBaselinePath = (): string =>
  fileURLToPath(
    new URL('../../../catalog/capability-baselines.json', import.meta.url)
  )
