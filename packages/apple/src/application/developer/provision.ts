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
  ProvisionTask
} from '@apple/application/developer/types.ts'
import {
  capabilityFeatureUpdates,
  featureValueMatches,
  v1CapabilityUpdates
} from '@apple/domain/capabilities.ts'
import {
  INCREASED_MEMORY_LIMIT_FEATURE,
  planAppIds
} from '@apple/domain/developer.ts'
import type {
  AppId,
  AppIdPlan,
  DevicePlatform,
  Team
} from '@apple/domain/types.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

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
    ({ featureKey, capabilityId }) =>
      !capabilityEnabled(appId, featureKey) &&
      !capabilityEnabled(appId, capabilityId)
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

/** PATCHes needed for requested memory capabilities (existing App IDs already known enabled are skipped). */
const increasedMemoryRequests = (
  bundles: readonly BundleRequest[],
  plan: AppIdPlan
): number => {
  const reused = new Map(plan.reuse.map((appId) => [appId.identifier, appId]))

  return bundles.filter((bundle) => {
    if (bundle.increasedMemoryLimit !== true) return false
    const existing = reused.get(bundle.identifier)

    return !existing || !hasIncreasedMemoryLimit(existing)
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

const enableV1Capabilities = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  appIds: ReadonlyMap<string, AppId>,
  includePaid: boolean,
  counter: Counter,
  doneCount: number,
  taskTotal: number
): Promise<void> => {
  let done = doneCount

  for (const bundle of bundles) {
    const appId = appIds.get(bundle.identifier)
    if (!appId) continue
    for (const capability of missingV1Capabilities(
      bundle,
      appId,
      includePaid
    )) {
      try {
        await ctx.enableBundleIdCapability(
          team,
          appId,
          capability.capabilityId,
          capability.settings
        )
      } catch (error) {
        // Each capability is an independent write: one refusal does not discard the app's other capabilities.
        ctx.deps.logger.warn('app capability was not enabled', {
          request: 'developer',
          action: 'createBundleIdCapability',
          identifier: bundle.identifier,
          capability: capability.capabilityId,
          cause: error
        })
      }
      done += 1
      counter.done('app-ids', done, taskTotal)
    }
  }
}

const enableIncreasedMemoryLimits = async (
  ctx: DeveloperContext,
  team: Team,
  bundles: readonly BundleRequest[],
  appIds: ReadonlyMap<string, AppId>,
  counter: Counter,
  createdCount: number,
  taskTotal: number
): Promise<void> => {
  let done = createdCount

  for (const bundle of bundles) {
    if (bundle.increasedMemoryLimit !== true) continue
    const appId = appIds.get(bundle.identifier)
    if (!appId || hasIncreasedMemoryLimit(appId)) continue
    try {
      await ctx.enableIncreasedMemoryLimit(team, appId)
    } catch (error) {
      // An app can still install with the reduced memory limit it would have had before this capability existed.
      // The signer uses whatever the downloaded profile grants, so a refusal is degraded operation, not a bad signature.
      ctx.deps.logger.warn('increased memory limit was not enabled', {
        request: 'developer',
        action: 'bundleIdCapabilities',
        identifier: bundle.identifier,
        cause: error
      })
    }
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
  const memoryRequests = increasedMemoryRequests(bundles, plan)
  const capabilityRequests = v1CapabilityRequests(bundles, plan, !team.isFree)
  const appIdTaskTotal =
    plan.create.length + legacyRequests + memoryRequests + capabilityRequests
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

  await enableIncreasedMemoryLimits(
    ctx,
    team,
    bundles,
    byIdentifier,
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
    counter,
    plan.create.length + legacyRequests + memoryRequests,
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
