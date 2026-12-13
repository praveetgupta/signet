// App IDs, app groups and the provisioning profile of an App ID.

import type { DeveloperContext } from '@apple/application/developer/context.ts'
import { featureValueMatches } from '@apple/domain/capabilities.ts'
import {
  APP_GROUPS_FEATURE,
  INCREASED_MEMORY_LIMIT_FEATURE,
  normalizeAppIdName,
  planAppIds
} from '@apple/domain/developer.ts'
import type {
  AppGroup,
  AppId,
  AppIdPlan,
  AppIdQuota,
  DevicePlatform,
  ProvisioningProfile,
  Team
} from '@apple/domain/types.ts'
import {
  toAppGroup,
  toAppGroups,
  toAppIds,
  toCreatedAppId,
  toProfile
} from '@apple/infrastructure/developer/parse.ts'
import type { PlistValue } from '@signet/kernel'

export const listAppIds = async (
  ctx: DeveloperContext,
  team: Team
): Promise<{ appIds: AppId[]; quota: AppIdQuota }> =>
  toAppIds(await ctx.teamRequest(team, 'listAppIds'), ctx.skip('App ID'))

export const createAppId = async (
  ctx: DeveloperContext,
  team: Team,
  identifier: string,
  name: string
): Promise<AppId> => {
  const response = await ctx.teamRequest(team, 'addAppId', [
    ['identifier', identifier],
    ['name', normalizeAppIdName(name)]
  ])
  ctx.deps.logger.info('created App ID', { identifier })
  return toCreatedAppId(response)
}

export const deleteAppId = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId
): Promise<void> => {
  await ctx.teamRequest(team, 'deleteAppId', [['appIdId', appId.id]])
}

/** Enables legacy App ID feature keys in one update and returns Apple's resulting App ID state. */
export const updateAppIdFeatures = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId,
  features: readonly (readonly [string, PlistValue])[]
): Promise<AppId> => {
  // Xcode-style clients send enabled legacy features back as a whole: partial updates must not read as disabling
  // them. The memory capability is deliberately omitted because the legacy endpoint cannot write it.
  const merged = new Map<string, PlistValue>()
  for (const key of appId.enabledFeatures ?? []) {
    const value = appId.features[key]
    if (key === INCREASED_MEMORY_LIMIT_FEATURE || value === undefined) continue
    merged.set(key, value)
  }
  for (const [key, value] of features) merged.set(key, value)

  return toCreatedAppId(
    await ctx.teamRequest(team, 'updateAppId', [
      ['appIdId', appId.id],
      ...merged
    ])
  )
}

/** Plans App IDs for `identifiers` without changing anything. */
export const planTeamAppIds = async (
  ctx: DeveloperContext,
  team: Team,
  identifiers: readonly string[]
): Promise<AppIdPlan> => {
  const { appIds, quota } = await listAppIds(ctx, team)

  return planAppIds(identifiers, appIds, quota, ctx.deps.clock.now())
}

export const listAppGroups = async (
  ctx: DeveloperContext,
  team: Team
): Promise<AppGroup[]> =>
  toAppGroups(
    await ctx.teamRequest(team, 'listApplicationGroups'),
    ctx.skip('app group')
  )

export const ensureAppGroup = async (
  ctx: DeveloperContext,
  team: Team,
  identifier: string
): Promise<AppGroup> => {
  const existing = (await listAppGroups(ctx, team)).find(
    (group) => group.identifier === identifier
  )
  if (existing) return existing
  const response = await ctx.teamRequest(team, 'addApplicationGroup', [
    ['identifier', identifier],
    ['name', normalizeAppIdName(identifier)]
  ])

  return toAppGroup(response)
}

/** Enables App Groups on the App ID when needed, then assigns `group` to it. */
export const assignAppGroup = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId,
  group: AppGroup
): Promise<void> => {
  const appGroupsEnabled =
    featureValueMatches(appId.features[APP_GROUPS_FEATURE], true) ||
    appId.enabledFeatures?.includes(APP_GROUPS_FEATURE) === true
  if (!appGroupsEnabled)
    await updateAppIdFeatures(ctx, team, appId, [[APP_GROUPS_FEATURE, true]])
  await ctx.teamRequest(team, 'assignApplicationGroupToAppId', [
    ['appIdId', appId.id],
    ['applicationGroups', group.id]
  ])
}

/** The team's profile for an App ID, for the devices registered under `platform` (an Apple TV's is `tvos`). */
export const downloadProfile = async (
  ctx: DeveloperContext,
  team: Team,
  appId: AppId,
  platform: DevicePlatform = 'ios'
): Promise<ProvisioningProfile> =>
  toProfile(
    await ctx.teamRequest(
      team,
      'downloadTeamProvisioningProfile',
      [['appIdId', appId.id]],
      platform
    )
  )
