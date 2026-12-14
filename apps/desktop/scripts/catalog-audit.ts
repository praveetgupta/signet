// Maintainer tool: audits every recommended catalog release, plus every mutable checksumless channel. It downloads
// and inspects each pinned or changed IPA; a channel whose current digest still matches its reviewed baseline is
// already represented by that baseline — mutable digests only when they come from the GitHub API, pinned digests
// always, because the catalog pin fixes the exact bytes.
// Resolution proves the asset and checksum; inspection proves the catalog's bundle ids,
// direct-release versions, minimum-iOS metadata and privacy/capability declarations against the bytes users would install.
// Mutable channels are also compared with their reviewed capability baseline: versions may roll forward, but
// permission, privacy, entitlement, minimum-iOS and bundle-structure drift fails the audit for maintainer review.
//
//   pnpm --filter @signet/desktop catalog-audit
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import { createCatalog } from '@signet/catalog'
import { ErrorCode, type HttpClient, SignetError } from '@signet/kernel'
import { type IpaCapabilityDeclarations, inspectIpa } from '@signet/signer'

import {
  auditChannels,
  baselineCatalogProblems,
  baselineCoverageProblems,
  capabilityBaselineFacts,
  capabilityBaselinePath,
  containsUnreadableFacts,
  diffCapabilityFacts,
  readCapabilityBaselines
} from './catalog-capability-baseline.ts'

const versionNumber = (version: string): number =>
  version
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
    .reduce((packed, part) => packed * 1000 + part, 0)

const permissionLabel = (key: string): string =>
  key.replace(/^NS/, '').replace(/UsageDescription$/, '')

const interestingEntitlement = (key: string): boolean =>
  key !== 'com.apple.developer.team-identifier' &&
  (key.startsWith('com.apple.developer.') ||
    key === 'get-task-allow' ||
    key === 'aps-environment')

const LIST_LIMIT = 8

const list = (label: string, values: readonly string[]): string | undefined => {
  if (values.length === 0) return undefined
  const shown = values.slice(0, LIST_LIMIT).join(',')
  const more = values.length - LIST_LIMIT

  const suffix = more > 0 ? `,+${more}-more` : ''

  return `${label}=${shown}${suffix}`
}

const privacySummary = (capabilities: IpaCapabilityDeclarations): string => {
  const manifest = capabilities.privacyManifest
  if (!manifest) return 'manifest=none'
  if (!manifest.valid) return 'manifest=invalid'
  const parts = [
    manifest.tracking ? 'tracking' : undefined,
    manifest.collectedData.some((entry) => entry.linked)
      ? 'linked-data'
      : undefined,
    manifest.collectedData.some((entry) => entry.tracking)
      ? 'tracking-data'
      : undefined,
    list('domains', manifest.trackingDomains),
    list('collects', manifest.collectedDataTypes),
    list('apis', manifest.accessedApiTypes)
  ].filter((part): part is string => part !== undefined)

  return `manifest=${parts.length > 0 ? parts.join('+') : 'present'}`
}

const transportSummaries = (
  security: IpaCapabilityDeclarations['transportSecurity']
): string[] =>
  [
    security.allowsArbitraryLoads ? 'ats=arbitrary' : undefined,
    security.allowsArbitraryLoadsForMedia ? 'ats=arbitrary-media' : undefined,
    security.allowsArbitraryLoadsInWebContent ? 'ats=arbitrary-web' : undefined,
    security.allowsLocalNetworking ? 'ats=local-networking' : undefined,
    list('ats-exceptions', security.exceptionDomains),
    list('ats-insecure', security.insecureExceptionDomains)
  ].filter((part): part is string => part !== undefined)

const capabilitySummary = (capabilities: IpaCapabilityDeclarations): string => {
  const flags = [
    capabilities.fileSharingEnabled ? 'file-sharing' : undefined,
    capabilities.openingDocumentsInPlace ? 'documents-in-place' : undefined
  ].filter((flag): flag is string => flag !== undefined)

  return [
    list(
      'permissions',
      capabilities.usageDescriptions.map(({ key }) => permissionLabel(key))
    ),
    list('background', capabilities.backgroundModes),
    list('requires', capabilities.requiredDeviceCapabilities),
    list('bonjour', capabilities.bonjourServices),
    list('accessory', capabilities.externalAccessoryProtocols),
    list('queries', capabilities.applicationQuerySchemes),
    list('url-schemes', capabilities.urlSchemes),
    ...transportSummaries(capabilities.transportSecurity),
    list(
      'entitlements',
      capabilities.activeEntitlementKeys.filter(interestingEntitlement)
    ),
    list('flags', flags),
    privacySummary(capabilities)
  ]
    .filter((part): part is string => part !== undefined)
    .join(' ')
}

// Reusing checksum-verified files is safe and saves downloading multi-gigabyte releases on every audit.
const cacheDir =
  process.env.SIGNET_CATALOG_AUDIT_CACHE ??
  (await mkdtemp(join(tmpdir(), 'signet-catalog-audit-')))
const nodeHttp = createNodeHttpClient({ publicOnly: true })
const githubToken = process.env.GITHUB_TOKEN ?? process.env.GITHUB_USER_TOKEN
const http: HttpClient = {
  request: (request) =>
    nodeHttp.request({
      ...request,
      headers: {
        ...request.headers,
        ...(githubToken && request.url.startsWith('https://api.github.com/')
          ? { authorization: `Bearer ${githubToken}` }
          : {})
      }
    })
}
const catalog = createCatalog({
  http,
  store: createFileDownloadStore(cacheDir),
  // Always the checkout's built-in manifest: auditing a catalog change must not read the older copy published on main.
  config: { manifestUrl: 'http://127.0.0.1:9/catalog-unavailable' }
})
const manifest = await catalog.manifest()
const baselines = await readCapabilityBaselines(capabilityBaselinePath())
const coverageProblems = baselineCoverageProblems(manifest, baselines)
for (const problem of coverageProblems) console.log(`baseline ${problem}`)
const staleCoverage = coverageProblems.filter((problem) =>
  problem.includes('does not belong')
)
let failures = staleCoverage.length
const targets = manifest.apps.flatMap((app) =>
  auditChannels(app).flatMap((channel) => {
    const releaseLocation = app.channels[channel]

    return releaseLocation ? [{ app, channel, releaseLocation }] : []
  })
)

const NETWORK_ATTEMPTS = 3

const withNetworkRetries = async <T>(
  label: string,
  action: () => Promise<T>
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action()
    } catch (error) {
      const offline =
        error instanceof SignetError && error.code === ErrorCode.Offline
      if (!offline || attempt === NETWORK_ATTEMPTS) throw error
      console.log(
        `${label}: network unavailable; retrying (${attempt + 1}/${NETWORK_ATTEMPTS})`
      )
      await delay(2000 * attempt)
    }
  }
}

console.log(`auditing ${targets.length} catalog channels; cache ${cacheDir}`)
for (const { app, channel, releaseLocation } of targets) {
  try {
    const release = await withNetworkRetries(`${app.id} ${channel}`, () =>
      catalog.resolve(app.id, channel)
    )
    const baseline = baselines.apps[app.id]?.[channel]
    if (
      baseline?.reviewedSha256 === release.sha256 &&
      (releaseLocation.sha256 !== undefined ||
        release.checksumSource === 'github-api')
    ) {
      const problems = [...baselineCatalogProblems(app, baseline)]
      if (containsUnreadableFacts(baseline.facts))
        problems.push('reviewed baseline contains unreadable capability facts')
      if (problems.length > 0) failures++
      console.log(
        problems.length > 0
          ? `${app.id}: ${channel} unchanged reviewed ${release.version}@${release.sha256.slice(0, 12)}; PROBLEMS ${problems.join(' | ')}; inspect and refresh the baseline with pnpm --filter @signet/desktop catalog-baseline -- ${app.id} ${channel}`
          : `${app.id}: ${channel} unchanged reviewed ${release.version}@${release.sha256.slice(0, 12)}; exact bytes already passed capability audit`
      )
      continue
    }
    const downloaded = await withNetworkRetries(`${app.id} ${channel}`, () =>
      catalog.download(release)
    )
    const inspection = await inspectIpa(downloaded.file)
    const problems: string[] = []
    const details: string[] = []
    if (inspection.app.identifier !== app.bundleId)
      problems.push(
        `bundle id catalog=${app.bundleId} actual=${inspection.app.identifier}`
      )
    if ('url' in releaseLocation && inspection.app.version !== release.version)
      problems.push(
        `version catalog=${release.version} actual=${inspection.app.version ?? 'missing'}`
      )
    const catalogMinimum = app.minimumIos
    const actualMinimum = inspection.app.minimumOSVersion
    if (
      catalogMinimum &&
      actualMinimum &&
      versionNumber(catalogMinimum) < versionNumber(actualMinimum)
    )
      problems.push(
        `minimum iOS catalog=${catalogMinimum} actual=${actualMinimum}`
      )
    if (!actualMinimum) problems.push('actual MinimumOSVersion missing')
    if (!inspection.app.architectures.includes('arm64'))
      problems.push(
        `architectures ${inspection.app.architectures.join(',') || 'none'}`
      )

    if (!baseline)
      problems.push(
        `missing capability baseline; after review accept it with pnpm --filter @signet/desktop catalog-baseline -- ${app.id} ${channel}`
      )
    if (
      releaseLocation.sha256 &&
      baseline &&
      baseline.reviewedSha256 !== release.sha256
    )
      problems.push(
        `pinned release ${release.sha256.slice(0, 12)} no longer matches reviewed baseline ${baseline.reviewedSha256?.slice(0, 12) ?? 'unknown'}; after review refresh it with pnpm --filter @signet/desktop catalog-baseline -- ${app.id} ${channel}`
      )
    if (!releaseLocation.sha256 && baseline) {
      const currentFacts = capabilityBaselineFacts(inspection)
      if (containsUnreadableFacts(currentFacts))
        problems.push(
          'capability facts unreadable; improve entitlement inspection before accepting this artifact'
        )
      const drift = diffCapabilityFacts(baseline.facts, currentFacts)
      if (drift.length > 0) {
        problems.push(
          `capability drift baseline=${baseline.reviewedVersion ?? 'unknown'}@${baseline.reviewedSha256?.slice(0, 12) ?? 'unknown'} current=${release.version}@${release.sha256.slice(0, 12)} (${drift.length} differences)`
        )
        details.push(...drift.slice(0, 12))
        if (drift.length > 12)
          details.push(`… ${drift.length - 12} more capability differences`)
        details.push(
          `if upstream intentionally changed these declarations, review it and accept the new baseline with pnpm --filter @signet/desktop catalog-baseline -- ${app.id} ${channel}`
        )
      }
    }

    if (problems.length > 0) failures++
    const groups = [
      list('groups', inspection.appGroups),
      list('keychain', inspection.keychainAccessGroups)
    ]
      .filter((part): part is string => part !== undefined)
      .join(' ')
    const groupSummary = groups ? `; ${groups}` : ''
    const capabilities = capabilitySummary(inspection.capabilities)
    const summary = `${app.id}: ${channel} ${inspection.app.name} ${inspection.app.version ?? release.version}; id ${inspection.app.identifier}; min ${actualMinimum ?? '?'}; arch ${inspection.app.architectures.join(',') || 'none'}; nested ${inspection.nested.length}${groupSummary}; ${capabilities}`
    const detail = details.length > 0 ? `\n  ${details.join('\n  ')}` : ''
    console.log(
      problems.length
        ? `${summary}; PROBLEMS ${problems.join(' | ')}${detail}`
        : summary
    )
  } catch (error) {
    failures++
    console.log(
      `${app.id} ${channel}: ERROR ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

console.log(
  failures ? `audit failed with ${failures} failures` : 'audit passed'
)
if (failures) process.exitCode = 1
