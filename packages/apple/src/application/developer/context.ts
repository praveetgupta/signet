// What every developer-services use case shares: authenticated requests for one session, and logging of
// malformed list entries.

import type { AppTokenService } from '@apple/application/app-token.ts'
import { anisetteForSession } from '@apple/application/session-anisette.ts'
import type { AnisetteService } from '@apple/application/types.ts'
import type {
  AppId,
  AppIdV1Capability,
  AppleSession,
  CapabilityV1Update,
  DevicePlatform,
  Team
} from '@apple/domain/types.ts'
import {
  enableBundleIdCapability as enableBundleIdCapabilityRequest,
  enableRelationshipCapabilities as enableRelationshipCapabilitiesRequest,
  listBundleIdCapabilities as listBundleIdCapabilitiesRequest,
  updateBundleIdCapability as updateBundleIdCapabilityRequest
} from '@apple/infrastructure/developer/capabilities.ts'
import { developerRequest } from '@apple/infrastructure/developer/client.ts'
import type {
  DeveloperFields,
  DeveloperPlatform,
  DeveloperRequestOptions
} from '@apple/infrastructure/developer/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import { compact, type PlistDict } from '@signet/kernel'

export type DeveloperContext = {
  readonly deps: AppleDeps
  readonly request: (
    action: string,
    platform: DeveloperPlatform,
    fields?: DeveloperFields
  ) => Promise<PlistDict>
  /** An `ios/` request (or `tvos/` for an Apple TV) on behalf of `team` (`teamId` is sent first). */
  readonly teamRequest: (
    team: Team,
    action: string,
    fields?: DeveloperFields,
    platform?: DevicePlatform
  ) => Promise<PlistDict>
  /** A callback that logs a skipped malformed `what` entry (only its keys, never values). */
  readonly skip: (what: string) => (entry: unknown) => void
  /** Enables relationship-managed capabilities on one App ID in one write; the request itself is atomic once started. */
  readonly enableRelationshipCapabilities: (
    team: Team,
    appId: AppId,
    capabilityIds: readonly string[],
    preservedCapabilities?: readonly AppIdV1Capability[]
  ) => Promise<void>
  /** Creates one developer-services v1 capability on one App ID; the request itself is atomic once started. */
  readonly enableBundleIdCapability: (
    team: Team,
    appId: AppId,
    capabilityId: string,
    settings?: CapabilityV1Update['settings']
  ) => Promise<void>
  /** Lists existing developer-services v1 capability relationships; this read is cancellable. */
  readonly listBundleIdCapabilities: (
    team: Team,
    appId: AppId
  ) => Promise<readonly AppIdV1Capability[]>
  /** Updates one existing developer-services v1 capability relationship; the write is atomic once started. */
  readonly updateBundleIdCapability: (
    team: Team,
    capability: AppIdV1Capability,
    settings?: CapabilityV1Update['settings']
  ) => Promise<void>
  /** Same requests without caller cancellation, for finishing a server-side write that has already started. */
  readonly uncancelledRequest: DeveloperContext['request']
  readonly uncancelledTeamRequest: DeveloperContext['teamRequest']
}

export const createDeveloperContext = (
  deps: AppleDeps,
  anisette: AnisetteService,
  tokens: AppTokenService,
  session: AppleSession,
  signal?: AbortSignal
): DeveloperContext => {
  const options: DeveloperRequestOptions = compact({
    anisette: () => anisetteForSession(anisette, session, signal),
    auth: async () => ({
      token: (await tokens.appToken(session, undefined, signal)).token,
      adsid: session.adsid
    }),
    signal
  })
  const request: DeveloperContext['request'] = (
    action,
    platform,
    fields = []
  ) => developerRequest(deps, options, action, platform, fields)
  const uncancelledOptions: DeveloperRequestOptions = {
    anisette: () => anisetteForSession(anisette, session),
    auth: async () => ({
      token: (await tokens.appToken(session)).token,
      adsid: session.adsid
    })
  }
  const uncancelledRequest: DeveloperContext['request'] = (
    action,
    platform,
    fields = []
  ) => developerRequest(deps, uncancelledOptions, action, platform, fields)

  return {
    deps,
    request,
    teamRequest: (team, action, fields = [], platform = 'ios') =>
      request(action, platform, [['teamId', team.id], ...fields]),
    enableRelationshipCapabilities: (
      team,
      appId,
      capabilityIds,
      preservedCapabilities
    ) =>
      enableRelationshipCapabilitiesRequest(
        deps,
        options,
        team,
        appId,
        capabilityIds,
        preservedCapabilities
      ),
    enableBundleIdCapability: (team, appId, capabilityId, settings) =>
      enableBundleIdCapabilityRequest(
        deps,
        options,
        team,
        appId,
        capabilityId,
        settings
      ),
    listBundleIdCapabilities: (team, appId) =>
      listBundleIdCapabilitiesRequest(deps, options, team, appId),
    updateBundleIdCapability: (team, capability, settings) =>
      updateBundleIdCapabilityRequest(
        deps,
        options,
        team,
        capability,
        settings
      ),
    uncancelledRequest,
    uncancelledTeamRequest: (team, action, fields = [], platform = 'ios') =>
      uncancelledRequest(action, platform, [['teamId', team.id], ...fields]),
    skip: (what) => (entry) =>
      deps.logger.warn(`skipped a malformed ${what} entry`, {
        keys: entry && typeof entry === 'object' ? Object.keys(entry) : []
      })
  }
}
