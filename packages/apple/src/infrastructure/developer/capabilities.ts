// Apple's JSON:API developer-services capability writes. Increased Memory Limit follows the Xcode/AltSign/GetMoreRam
// PATCH shape; ordinary portal capabilities use individual create requests because one capability must not block another.

import type { AppId, CapabilityV1Update, Team } from '@apple/domain/types.ts'
import type { DeveloperRequestOptions } from '@apple/infrastructure/developer/types.ts'
import { fetchApple } from '@apple/infrastructure/http.ts'
import type { AppleDeps } from '@apple/types.ts'
import { ErrorCode, SignetError, utf8Decode } from '@signet/kernel'

const JSON_API_CONTENT_TYPE = 'application/vnd.api+json'
const INCREASED_MEMORY_LIMIT_CAPABILITY = 'INCREASED_MEMORY_LIMIT'
const MAX_RESPONSE_BYTES = 1024 * 1024

/** One v1 developer-services resource URL, from the configured base (whose path already ends in `/`). */
export const developerApiUrl = (deps: AppleDeps, path: string): string =>
  new URL(path, deps.config.developer.apiBaseUrl).toString()

const capability = (id: string) => ({
  type: 'bundleIdCapabilities',
  attributes: { enabled: true, settings: [] },
  relationships: {
    capability: { data: { id, type: 'capabilities' } }
  }
})

const requestBody = (team: Team, appId: AppId): string =>
  JSON.stringify({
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
          data: [capability(INCREASED_MEMORY_LIMIT_CAPABILITY)]
        }
      }
    }
  })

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Parses the success envelope enough to know Apple returned the changed resource. */
const assertBundleIdResponse = (body: Uint8Array): void => {
  let value: unknown
  try {
    value = JSON.parse(utf8Decode(body))
  } catch {
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: 'capability write: not JSON'
    })
  }
  if (!isRecord(value) || !isRecord(value.data))
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: 'capability write: no data resource'
    })
}

/**
 * Enables Increased Memory Limit on `appId`. This is a write, so the production context gives it the uncancelled
 * request options used for Apple mutations. Callers decide whether a refusal is fatal; free teams may refuse future
 * capabilities while an app can still run without them.
 */
export const enableIncreasedMemoryLimit = async (
  deps: AppleDeps,
  options: DeveloperRequestOptions,
  team: Team,
  appId: AppId
): Promise<void> => {
  const [anisette, auth] = await Promise.all([
    options.anisette(),
    options.auth()
  ])
  // A write that has not started yet must not start after cancellation; once started, it is allowed to finish.
  options.signal?.throwIfAborted()
  const response = await fetchApple(
    deps,
    developerApiUrl(deps, `bundleIds/${encodeURIComponent(appId.id)}`),
    {
      method: 'PATCH',
      headers: {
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
        'X-Apple-I-Locale': deps.config.locale
      },
      body: requestBody(team, appId),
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
  const [anisette, auth] = await Promise.all([
    options.anisette(),
    options.auth()
  ])
  // A write that has not started yet must not start after cancellation; once started, it is allowed to finish.
  options.signal?.throwIfAborted()
  const response = await fetchApple(
    deps,
    developerApiUrl(deps, 'bundleIdCapabilities'),
    {
      method: 'POST',
      headers: {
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
        'X-Apple-I-Locale': deps.config.locale
      },
      body: createCapabilityBody(team, appId, capabilityId, settings),
      maxBodyBytes: MAX_RESPONSE_BYTES
    }
  )
  assertBundleIdResponse(response.body)
}
