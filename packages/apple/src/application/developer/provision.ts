// `provisionApp`: everything the signer needs for one install, inside the free-account limits. The App ID budget is
// checked before anything is written.

import {
  assignAppGroup,
  createAppId,
  downloadProfile,
  ensureAppGroup,
  listAppIds,
  updateAppIdFeatures
} from '@apple/application/developer/app-ids.ts'
import type { DeveloperContext } from '@apple/application/developer/context.ts'
import { registerDevice } from '@apple/application/developer/devices.ts'
import type {
  BundleRequest,
  ProvisionProgress,
  ProvisionRequest,
  ProvisionResult,
  ProvisionTask,
  V1CapabilityLookup
} from '@apple/application/developer/types.ts'
import {
  capabilityFeatureUpdates,
  featureValueMatches,
  relationshipCapabilityIds,
  v1CapabilityUpdates
} from '@apple/domain/capabilities.ts'
import {
  INCREASED_MEMORY_LIMIT_FEATURE,
  planAppIds
} from '@apple/domain/developer.ts'
import type {
  AppId,
  AppIdPlan,
  AppIdV1Capability,
  DevicePlatform,
  Team
} from '@apple/domain/types.ts'
import { compact, ErrorCode, isAbortError, SignetError } from '@signet/kernel'

/** Counts the requests to Apple and reports each one done, within its task and overall. */
const progressCounter = (
  onProgress: ((progress: ProvisionProgress) => void) | undefined
) => {
  let overall = 0
  let expected = 1

  return {
    /** How many requests the whole provisioning makes, once it's known. */
    expect: (total: number) => {
      expected = Math.max(total, overall)
    },
    done: (task: ProvisionTask, done: number, total: number) => {
      overall += 1
      onProgress?.({
        task,
        done,
        total,
        fraction: Math.min(1, overall / expected)
      })
    }
  }
}

type Counter = ReturnType<typeof progressCounter>

const TEAM_REQUESTS = 2
const INCREASED_MEMORY_LIMIT_CAPABILITY = 'INCREASED_MEMORY_LIMIT'
const INCREASED_DEBUGGING_MEMORY_LIMIT_CAPABILITY =
  'INCREASED_MEMORY_LIMIT_DEBUGGING'

const featureEnabled = (value: unknown): boolean =>
  value === true || value === 'true' || value === 1

const hasIncreasedMemoryLimit = (appId: AppId): boolean =>
  featureEnabled(appId.features[INCREASED_MEMORY_LIMIT_FEATURE])

const capabilityEnabled = (appId: AppId | undefined, key: string): boolean =>
  featureValueMatches(appId?.features[key], true) ||
  appId?.enabledFeatures?.includes(key) === true

/** Legacy free-team feature fields still missing on this App ID. */
const missingCapabilityFeatures = (
  bundle: BundleRequest,
  appId: AppId | undefined
) =>
  capabilityFeatureUpdates(bundle.capabilities).filter(({ key, value }) =>
    value === true
      ? !capabilityEnabled(appId, key)
      : !featureValueMatches(appId?.features[key], value)
  )

/** Developer-services v1 capabilities still missing on this App ID. */
const missingV1Capabilities = (
  bundle: BundleRequest,
  appId: AppId | undefined,
  includePaid: boolean
) =>
  v1CapabilityUpdates(bundle.capabilities, includePaid).filter(
    ({ featureKey, capabilityId, settings }) =>
      !(
        capabilityEnabled(appId, featureKey) ||
        capabilityEnabled(appId, capabilityId)
      ) || (settings?.length ?? 0) > 0
  )

/** `updateAppId` writes needed for declared free-team-compatible capabilities. */
const legacyCapabilityRequests = (
  bundles: readonly BundleRequest[],
  plan: AppIdPlan
): number => {
  const reused = new Map(plan.reuse.map((appId) => [appId.identifier, appId]))

  return bundles.filter(
    (bundle) =>
      missingCapabilityFeatures(bundle, reused.get(bundle.identifier)).length >
      0
  ).length
}

/** Individual developer-services v1 writes needed for declared paid-team capabilities. */
const v1CapabilityRequests = (
  bundles: readonly BundleRequest[],
  plan: AppIdPlan,
  includePaid: boolean
): number => {
  const reused = new Map(plan.reuse.map((appId) => [appId.identifier, appId]))

  return bundles.reduce(
    (count, bundle) =>
      count +
      missingV1Capabilities(bundle, reused.get(bundle.identifier), includePaid)
        .length,
    0
  )
}

/** Relationship-managed capabilities requested for one bundle under this team's eligibility. */
const relationshipCapabilitiesOf = (
  bundle: BundleRequest,
  includePaid: boolean
): string[] => [
  ...(bundle.increasedMemoryLimit === true
    ? [INCREASED_MEMORY_LIMIT_CAPABILITY]
    : []),
  ...(includePaid && bundle.increasedDebuggingMemoryLimit === true
    ? [INCREASED_DEBUGGING_MEMORY_LIMIT_CAPABILITY]
    : []),
  ...relationshipCapabilityIds(bundle.capabilities, includePaid)
]

/** PATCHes potentially needed for relationship-managed capabilities (state reads can still prove them unnecessary). */
const relationshipRequests = (
  bundles: readonly BundleRequest[],
  plan: AppIdPlan,
  includePaid: boolean
): number => {
  const reused = new Map(plan.reuse.map((appId) => [appId.identifier, appId]))

  return bundles.filter((bundle) => {
    const capabilities = relationshipCapabilitiesOf(bundle, includePaid)
    if (capabilities.length === 0) return false
    const existing = reused.get(bundle.identifier)

    return (
      !existing ||
      capabilities.some(
        (capabilityId) =>
          capabilityId !== INCREASED_MEMORY_LIMIT_CAPABILITY ||
          !hasIncreasedMemoryLimit(existing)
      )
    )
  }).length
}

const assertEnoughAppIds = (plan: AppIdPlan, tryAnyway: boolean): void => {
  // Apple's count was negative and the user asked to try: Apple says itself whether it creates them.
  if (plan.enough || (tryAnyway && plan.isUnreliable)) return
  throw new SignetError(ErrorCode.AppIdQuotaExceeded, {
    data: compact({
      needed: plan.create.length,
      available: plan.available,
      nextSlotAt: plan.nextSlotAt?.toISOString(),
      unreliable: plan.isUnreliable
    })
  })
}

/** The planned App IDs plus the ones created now, by bundle identifier. */
const resolveAppIds = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  plan: AppIdPlan,
  counter: Counter,
  taskTotal: number
): Promise<Map<string, AppId>> => {
  const byIdentifier = new Map(
    plan.reuse.map((appId) => [appId.identifier, appId])
  )
  let created = 0

  for (const bundle of bundles) {
    if (byIdentifier.has(bundle.identifier)) continue
    byIdentifier.set(
      bundle.identifier,
      await createAppId(ctx, team, bundle.identifier, bundle.name)
    )
    created += 1
    counter.done('app-ids', created, taskTotal)
  }
  return byIdentifier
}

const enableLegacyCapabilities = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  appIds: Map<string, AppId>,
  counter: Counter,
  doneCount: number,
  taskTotal: number
): Promise<void> => {
  let done = doneCount

  for (const bundle of bundles) {
    const appId = appIds.get(bundle.identifier)
    if (!appId) continue
    const missing = missingCapabilityFeatures(bundle, appId)
    if (missing.length === 0) continue
    try {
      appIds.set(
        bundle.identifier,
        await updateAppIdFeatures(
          ctx,
          team,
          appId,
          missing.map(({ key, value }) => [key, value] as const)
        )
      )
    } catch (error) {
      // The downloaded profile remains authoritative: if Apple refuses a capability, the app is signed without it.
      ctx.deps.logger.warn('app capability features were not enabled', {
        request: 'developer',
        action: 'updateAppId',
        identifier: bundle.identifier,
        features: missing.map(({ key }) => key),
        cause: error
      })
    }
    done += 1
    counter.done('app-ids', done, taskTotal)
  }
}

/** Reads each reused App ID's v1 capability state once; new App IDs cannot have any yet. */
const isCancellationError = (error: unknown): boolean =>
  isAbortError(error) ||
  (error instanceof SignetError && error.code === ErrorCode.Aborted)

const createV1CapabilityLookup = (
  ctx: DeveloperContext,
  team: Team,
  createdIdentifiers: ReadonlySet<string>
): V1CapabilityLookup => {
  const cache = new Map<string, readonly AppIdV1Capability[] | undefined>()

  return async (appId) => {
    if (createdIdentifiers.has(appId.identifier)) return []
    if (cache.has(appId.identifier)) return cache.get(appId.identifier)
    try {
      const capabilities = await ctx.listBundleIdCapabilities(team, appId)
      cache.set(appId.identifier, capabilities)
      return capabilities
    } catch (error) {
      if (isCancellationError(error)) throw error
      // State reconciliation is an optimization and a safety improvement, not a requirement for provisioning.
      ctx.deps.logger.warn('app capability state was not read', {
        request: 'developer',
        action: 'listBundleIdCapabilities',
        identifier: appId.identifier,
        cause: error
      })
      cache.set(appId.identifier, undefined)
      return undefined
    }
  }
}

const canonicalJson = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalJson)
  if (typeof value !== 'object' || value === null) return value

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalJson(entry)])
  )
}

const sameCapabilitySettings = (
  actual: readonly unknown[],
  desired: unknown
): boolean =>
  JSON.stringify(canonicalJson(actual)) ===
  JSON.stringify(canonicalJson(desired ?? []))

const writeMissingV1Capability = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId,
  bundle: BundleRequest,
  capability: ReturnType<typeof v1CapabilityUpdates>[number],
  existingCapabilities: readonly AppIdV1Capability[] | undefined
): Promise<void> => {
  const existing = existingCapabilities?.find(
    (entry) => entry.capabilityType === capability.capabilityId
  )
  if (
    existing &&
    sameCapabilitySettings(existing.settings, capability.settings)
  )
    return

  const action = existing
    ? 'updateBundleIdCapability'
    : 'createBundleIdCapability'
  try {
    if (existing)
      await ctx.updateBundleIdCapability(team, existing, capability.settings)
    else
      await ctx.enableBundleIdCapability(
        team,
        appId,
        capability.capabilityId,
        capability.settings
      )
  } catch (error) {
    // Cancellation before the write starts is not a capability refusal: stop the provisioning run.
    if (isCancellationError(error)) throw error
    // Each capability is an independent write: one refusal does not discard the app's other capabilities.
    ctx.deps.logger.warn('app capability was not enabled', {
      request: 'developer',
      action,
      identifier: bundle.identifier,
      capability: capability.capabilityId,
      cause: error
    })
  }
}

const enableV1Capabilities = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  appIds: ReadonlyMap<string, AppId>,
  includePaid: boolean,
  lookup: V1CapabilityLookup,
  counter: Counter,
  doneCount: number,
  taskTotal: number
): Promise<void> => {
  let done = doneCount

  for (const bundle of bundles) {
    const appId = appIds.get(bundle.identifier)
    if (!appId) continue
    const missing = missingV1Capabilities(bundle, appId, includePaid)
    if (missing.length === 0) continue
    const existingCapabilities = await lookup(appId)

    for (const capability of missing) {
      await writeMissingV1Capability(
        ctx,
        team,
        appId,
        bundle,
        capability,
        existingCapabilities
      )
      done += 1
      counter.done('app-ids', done, taskTotal)
    }
  }
}

const relationshipCapabilityEnabled = (
  appId: AppId,
  existingCapabilities: readonly AppIdV1Capability[] | undefined,
  capabilityId: string
): boolean =>
  existingCapabilities?.some(
    (capability) => capability.capabilityType === capabilityId
  ) === true ||
  (capabilityId === INCREASED_MEMORY_LIMIT_CAPABILITY &&
    hasIncreasedMemoryLimit(appId))

const writeRelationshipCapabilities = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId,
  bundle: BundleRequest,
  capabilityIds: readonly string[],
  existingCapabilities: readonly AppIdV1Capability[]
): Promise<void> => {
  try {
    await ctx.enableRelationshipCapabilities(
      team,
      appId,
      capabilityIds,
      existingCapabilities
    )
  } catch (error) {
    // Cancellation before the write starts is not a capability refusal: stop the provisioning run.
    if (isCancellationError(error)) throw error
    // An app can still install with the reduced memory limit it would have had before this capability existed.
    // The signer uses whatever the downloaded profile grants, so a refusal is degraded operation, not a bad signature.
    ctx.deps.logger.warn('memory capabilities were not enabled', {
      request: 'developer',
      action: 'bundleIdCapabilities',
      identifier: bundle.identifier,
      capabilities: capabilityIds,
      cause: error
    })
  }
}

const enableRelationshipCapabilitySet = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  appIds: ReadonlyMap<string, AppId>,
  lookup: V1CapabilityLookup,
  includePaid: boolean,
  counter: Counter,
  createdCount: number,
  taskTotal: number
): Promise<void> => {
  let done = createdCount

  for (const bundle of bundles) {
    const capabilityIds = relationshipCapabilitiesOf(bundle, includePaid)
    if (capabilityIds.length === 0) continue
    const appId = appIds.get(bundle.identifier)
    if (!appId) continue
    if (
      capabilityIds.every(
        (capabilityId) =>
          capabilityId === INCREASED_MEMORY_LIMIT_CAPABILITY &&
          hasIncreasedMemoryLimit(appId)
      )
    )
      continue

    const existingCapabilities = await lookup(appId)
    if (existingCapabilities === undefined) {
      // The relationship PATCH may replace the whole set. Without a successful state read there is nothing safe to echo.
      ctx.deps.logger.warn(
        'relationship capabilities were not enabled because capability state was unavailable',
        {
          request: 'developer',
          action: 'bundleIdCapabilities',
          identifier: bundle.identifier,
          capabilities: capabilityIds
        }
      )
      done += 1
      counter.done('app-ids', done, taskTotal)
      continue
    }

    const alreadyEnabled = capabilityIds.every((capabilityId) =>
      relationshipCapabilityEnabled(appId, existingCapabilities, capabilityId)
    )
    if (!alreadyEnabled)
      await writeRelationshipCapabilities(
        ctx,
        team,
        appId,
        bundle,
        capabilityIds,
        existingCapabilities
      )
    done += 1
    counter.done('app-ids', done, taskTotal)
  }
}

const assignGroupToAll = async (
  ctx: DeveloperContext,
  team: Team,
  identifier: string,
  appIds: readonly AppId[],
  counter: Counter
): Promise<void> => {
  const total = appIds.length + 1
  const group = await ensureAppGroup(ctx, team, identifier)

  counter.done('app-group', 1, total)
  for (const [index, appId] of appIds.entries()) {
    await assignAppGroup(ctx, team, appId, group)
    counter.done('app-group', index + 2, total)
  }
}

const downloadProfiles = async (
  ctx: DeveloperContext,
  team: Team,
  appIds: ReadonlyMap<string, AppId>,
  platform: DevicePlatform,
  counter: Counter
): Promise<Map<string, Uint8Array>> => {
  const profiles = new Map<string, Uint8Array>()

  for (const [identifier, appId] of appIds) {
    profiles.set(
      identifier,
      (await downloadProfile(ctx, team, appId, platform)).data
    )
    counter.done('profiles', profiles.size, appIds.size)
  }
  return profiles
}

export const provisionApp = async (
  ctx: DeveloperContext,
  request: ProvisionRequest
): Promise<ProvisionResult> => {
  const { team, bundles } = request
  const platform = request.device.platform ?? 'ios'
  const counter = progressCounter(request.onProgress)

  // App IDs and app groups are the team's for every platform: only the device and its profiles are per platform.
  await registerDevice(ctx, team, { ...request.device, platform })
  counter.done('team', 1, TEAM_REQUESTS)

  const { appIds, quota } = await listAppIds(ctx, team)

  counter.done('team', TEAM_REQUESTS, TEAM_REQUESTS)

  const plan = planAppIds(
    bundles.map((bundle) => bundle.identifier),
    appIds,
    quota,
    ctx.deps.clock.now()
  )

  assertEnoughAppIds(plan, request.tryAnyway ?? false)
  const legacyRequests = legacyCapabilityRequests(bundles, plan)
  const relationshipWriteCount = relationshipRequests(
    bundles,
    plan,
    !team.isFree
  )
  const capabilityRequests = v1CapabilityRequests(bundles, plan, !team.isFree)
  const appIdTaskTotal =
    plan.create.length +
    legacyRequests +
    relationshipWriteCount +
    capabilityRequests
  // Every request from here: App IDs to make or update, the app group and its assignments, and one profile per bundle.
  counter.expect(
    TEAM_REQUESTS +
      appIdTaskTotal +
      (request.appGroup ? bundles.length + 1 : 0) +
      bundles.length
  )

  const byIdentifier = await resolveAppIds(
    ctx,
    team,
    bundles,
    plan,
    counter,
    appIdTaskTotal
  )
  const lookupV1Capabilities = createV1CapabilityLookup(
    ctx,
    team,
    new Set(plan.create)
  )
  // Legacy `updateAppId` writes are whole-feature-state writes in Xcode-style clients, so they all finish before
  // any developer-services v1 capability write. Successful legacy writes update the local App ID state before the
  // app-group legacy write can run.
  await enableLegacyCapabilities(
    ctx,
    team,
    bundles,
    byIdentifier,
    counter,
    plan.create.length,
    appIdTaskTotal
  )

  if (request.appGroup)
    await assignGroupToAll(
      ctx,
      team,
      request.appGroup,
      [...byIdentifier.values()],
      counter
    )

  await enableRelationshipCapabilitySet(
    ctx,
    team,
    bundles,
    byIdentifier,
    lookupV1Capabilities,
    !team.isFree,
    counter,
    plan.create.length + legacyRequests,
    appIdTaskTotal
  )
  await enableV1Capabilities(
    ctx,
    team,
    bundles,
    byIdentifier,
    !team.isFree,
    lookupV1Capabilities,
    counter,
    plan.create.length + legacyRequests + relationshipWriteCount,
    appIdTaskTotal
  )

  const profiles = await downloadProfiles(
    ctx,
    team,
    byIdentifier,
    platform,
    counter
  )
  ctx.deps.logger.info('provisioned app', {
    bundles: bundles.length,
    created: plan.create.length
  })
  return { appIds: byIdentifier, profiles, plan }
}
