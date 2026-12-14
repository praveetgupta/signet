// Apple's JSON:API developer-services capability writes. Increased Memory Limit follows the Xcode/AltSign/GetMoreRam
// PATCH shape; ordinary portal capabilities use individual create requests because one capability must not block another.

import type {
  AnisetteData,
  AppId,
  AppIdV1Capability,
  CapabilityV1Update,
  Team
} from '@apple/domain/types.ts'
import type {
  DeveloperAuth,
  DeveloperRequestOptions
} from '@apple/infrastructure/developer/types.ts'
import { fetchApple } from '@apple/infrastructure/http.ts'
import type { AppleDeps } from '@apple/types.ts'
import { ErrorCode, SignetError, utf8Decode } from '@signet/kernel'

const JSON_API_CONTENT_TYPE = 'application/vnd.api+json'
const INCREASED_MEMORY_LIMIT_CAPABILITY = 'INCREASED_MEMORY_LIMIT'
const INCREASED_DEBUGGING_MEMORY_LIMIT_CAPABILITY =
  'INCREASED_MEMORY_LIMIT_DEBUGGING'
const SUSTAINED_EXECUTION_CAPABILITY = 'SUSTAINED_EXECUTION'
const RELATIONSHIP_CAPABILITY_IDS = new Set([
  INCREASED_MEMORY_LIMIT_CAPABILITY,
  INCREASED_DEBUGGING_MEMORY_LIMIT_CAPABILITY,
  SUSTAINED_EXECUTION_CAPABILITY
])
const MAX_RESPONSE_BYTES = 1024 * 1024
const MAX_LISTED_CAPABILITIES = 200

/** One v1 developer-services resource URL, from the configured base (whose path already ends in `/`). */
export const developerApiUrl = (deps: AppleDeps, path: string): string =>
  new URL(path, deps.config.developer.apiBaseUrl).toString()

const jsonApiHeaders = (
  deps: AppleDeps,
  anisette: AnisetteData,
  auth: DeveloperAuth,
  methodOverride?: 'GET'
): Record<string, string> => ({
  ...anisette.headers,
  'Content-Type': JSON_API_CONTENT_TYPE,
  Accept: JSON_API_CONTENT_TYPE,
  'Accept-Language': 'en-us',
  'User-Agent': deps.config.developer.apiUserAgent,
  'X-Mme-Client-Info': anisette.identity.clientInfo,
  'X-Apple-App-Info': deps.config.xcode.appInfo,
  'X-Xcode-Version': deps.config.xcode.xcodeVersion,
  'X-Apple-I-Identity-Id': auth.adsid,
  'X-Apple-GS-Token': auth.token,
  'X-Apple-I-Locale': deps.config.locale,
  ...(methodOverride ? { 'X-HTTP-Method-Override': methodOverride } : {})
})

const capability = (id: string, settings: readonly unknown[] = []) => ({
  type: 'bundleIdCapabilities',
  attributes: { enabled: true, settings },
  relationships: {
    capability: { data: { id, type: 'capabilities' } }
  }
})

/** The relationship PATCH names a desired set, so echo existing capabilities before replacing managed entries. */
const requestBody = (
  team: Team,
  appId: AppId,
  capabilityIds: readonly string[],
  preservedCapabilities: readonly AppIdV1Capability[]
): string => {
  const desired = new Map<string, readonly unknown[]>()
  for (const capabilityState of preservedCapabilities)
    if (!desired.has(capabilityState.capabilityType))
      desired.set(capabilityState.capabilityType, capabilityState.settings)
  // These relationship capabilities have no settings; setting the same key again replaces a duplicate without dropping it.
  for (const capabilityId of capabilityIds) desired.set(capabilityId, [])

  return JSON.stringify({
    data: {
      id: appId.id,
      type: 'bundleIds',
      attributes: {
        name: appId.name,
        identifier: appId.identifier,
        teamId: team.id,
        seedId: team.id,
        bundleType: 'bundle',
        hasExclusiveManagedCapabilities: false
      },
      relationships: {
        bundleIdCapabilities: {
          data: [...desired].map(([id, settings]) => capability(id, settings))
        }
      }
    }
  })
}

const createCapabilityBody = (
  team: Team,
  appId: AppId,
  capabilityId: string,
  settings: CapabilityV1Update['settings'] = []
): string =>
  JSON.stringify({
    data: {
      type: 'bundleIdCapabilities',
      attributes: {
        capabilityType: capabilityId,
        settings,
        // xtool's private-services middleware injects the team into every v1 write; send it explicitly.
        teamId: team.id
      },
      relationships: {
        bundleId: { data: { id: appId.id, type: 'bundleIds' } },
        capability: { data: { id: capabilityId, type: 'capabilities' } }
      }
    }
  })

const updateCapabilityBody = (
  team: Team,
  capabilityState: AppIdV1Capability,
  settings: CapabilityV1Update['settings'] = []
): string =>
  JSON.stringify({
    data: {
      type: 'bundleIdCapabilities',
      id: capabilityState.id,
      attributes: {
        capabilityType: capabilityState.capabilityType,
        settings,
        teamId: team.id
      }
    }
  })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseJson = (body: Uint8Array, message: string): unknown => {
  try {
    return JSON.parse(utf8Decode(body))
  } catch {
    throw new SignetError(ErrorCode.AppleProtocolError, { message })
  }
}

/** Parses the success envelope enough to know Apple returned the changed resource. */
const assertBundleIdResponse = (body: Uint8Array): void => {
  const value = parseJson(body, 'capability write: not JSON')
  if (!isRecord(value) || !isRecord(value.data))
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: 'capability write: no data resource'
    })
}

const malformedCapabilityList = (): SignetError =>
  new SignetError(ErrorCode.AppleProtocolError, {
    message: 'capability list: malformed resource'
  })

const parseCapabilityResource = (entry: unknown): AppIdV1Capability => {
  if (!isRecord(entry) || !isRecord(entry.attributes))
    throw malformedCapabilityList()
  const { id, type } = entry
  const { capabilityType, settings } = entry.attributes
  if (
    type !== 'bundleIdCapabilities' ||
    typeof id !== 'string' ||
    id.length === 0 ||
    typeof capabilityType !== 'string' ||
    capabilityType.length === 0
  )
    throw malformedCapabilityList()

  return {
    id,
    capabilityType,
    settings: Array.isArray(settings) ? [...settings] : []
  }
}

const parseCapabilityList = (body: Uint8Array): AppIdV1Capability[] => {
  const value = parseJson(body, 'capability list: not JSON')
  if (!isRecord(value) || !Array.isArray(value.data))
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: 'capability list: no data resources'
    })

  if (value.data.length > MAX_LISTED_CAPABILITIES)
    throw malformedCapabilityList()
  return value.data.map(parseCapabilityResource)
}

const v1Auth = async (options: DeveloperRequestOptions) =>
  Promise.all([options.anisette(), options.auth()])

/**
 * Lists the capability relationships of one App ID. Xcode's private v1 API tunnels reads as POSTs with
 * `X-HTTP-Method-Override` and carries the ordinary query in `urlEncodedQueryParams`; this is a read and remains cancellable.
 */
export const listBundleIdCapabilities = async (
  deps: AppleDeps,
  options: DeveloperRequestOptions,
  team: Team,
  appId: AppId
): Promise<readonly AppIdV1Capability[]> => {
  const [anisette, auth] = await v1Auth(options)
  const query = new URLSearchParams({ teamId: team.id }).toString()
  const response = await fetchApple(
    deps,
    developerApiUrl(
      deps,
      `bundleIds/${encodeURIComponent(appId.id)}/bundleIdCapabilities`
    ),
    {
      method: 'POST',
      headers: jsonApiHeaders(deps, anisette, auth, 'GET'),
      body: JSON.stringify({ urlEncodedQueryParams: query }),
      maxBodyBytes: MAX_RESPONSE_BYTES,
      ...(options.signal ? { signal: options.signal } : {})
    }
  )

  return parseCapabilityList(response.body)
}

/**
 * Enables relationship-managed capabilities on `appId`. This is a write, so it is allowed to finish once started.
 * Callers decide whether a refusal is fatal; Apple may refuse a capability while an app can still run without it.
 */
export const enableRelationshipCapabilities = async (
  deps: AppleDeps,
  options: DeveloperRequestOptions,
  team: Team,
  appId: AppId,
  capabilityIds: readonly string[],
  preservedCapabilities: readonly AppIdV1Capability[] = []
): Promise<void> => {
  if (
    capabilityIds.length === 0 ||
    capabilityIds.some((id) => !RELATIONSHIP_CAPABILITY_IDS.has(id))
  )
    throw new SignetError(ErrorCode.Unexpected, {
      message: 'relationship capability write needs a known capability'
    })

  const [anisette, auth] = await v1Auth(options)
  // A write that has not started yet must not start after cancellation; once started, it is allowed to finish.
  options.signal?.throwIfAborted()
  const response = await fetchApple(
    deps,
    developerApiUrl(deps, `bundleIds/${encodeURIComponent(appId.id)}`),
    {
      method: 'PATCH',
      headers: jsonApiHeaders(deps, anisette, auth),
      body: requestBody(team, appId, capabilityIds, preservedCapabilities),
      maxBodyBytes: MAX_RESPONSE_BYTES
    }
  )
  assertBundleIdResponse(response.body)
}

/**
 * Enables one ordinary capability with the developer-services v1 create endpoint. Creating each capability separately
 * keeps one refusal from discarding the other declared capabilities.
 */
export const enableBundleIdCapability = async (
  deps: AppleDeps,
  options: DeveloperRequestOptions,
  team: Team,
  appId: AppId,
  capabilityId: string,
  settings: CapabilityV1Update['settings'] = []
): Promise<void> => {
  const [anisette, auth] = await v1Auth(options)
  // A write that has not started yet must not start after cancellation; once started, it is allowed to finish.
  options.signal?.throwIfAborted()
  const response = await fetchApple(
    deps,
    developerApiUrl(deps, 'bundleIdCapabilities'),
    {
      method: 'POST',
      headers: jsonApiHeaders(deps, anisette, auth),
      body: createCapabilityBody(team, appId, capabilityId, settings),
      maxBodyBytes: MAX_RESPONSE_BYTES
    }
  )
  assertBundleIdResponse(response.body)
}

/** Updates the settings of one existing capability relationship; the write is atomic once started. */
export const updateBundleIdCapability = async (
  deps: AppleDeps,
  options: DeveloperRequestOptions,
  team: Team,
  capabilityState: AppIdV1Capability,
  settings: CapabilityV1Update['settings'] = []
): Promise<void> => {
  const [anisette, auth] = await v1Auth(options)
  // A write that has not started yet must not start after cancellation; once started, it is allowed to finish.
  options.signal?.throwIfAborted()
  const response = await fetchApple(
    deps,
    developerApiUrl(
      deps,
      `bundleIdCapabilities/${encodeURIComponent(capabilityState.id)}`
    ),
    {
      method: 'PATCH',
      headers: jsonApiHeaders(deps, anisette, auth),
      body: updateCapabilityBody(team, capabilityState, settings),
      maxBodyBytes: MAX_RESPONSE_BYTES
    }
  )
  assertBundleIdResponse(response.body)
}
