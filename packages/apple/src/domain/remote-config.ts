// The signed release-independent Apple client configuration: a deliberately small, strict subset of AppleConfig.
// Endpoint overrides may move only inside apple.com; anisette servers and their list are never remote-controlled here.
import type {
  AppleConfigOverrides,
  AppleEndpoints,
  RemoteAppleConfigValidation
} from '@apple/domain/types.ts'

export const REMOTE_APPLE_CONFIG_SCHEMA = 1
export const REMOTE_APPLE_CONFIG_MAX_BYTES = 64 * 1024

const hasNonPrintableAscii = (value: string): boolean => {
  for (const character of value) {
    const code = character.charCodeAt(0)
    // These values become HTTP headers or Apple protocol tokens; printable ASCII is the entire legitimate space.
    if (code < 32 || code > 126) return true
  }
  return false
}

const APP_INFO = /^[A-Za-z0-9.-]+$/
const CLIENT_TOKEN = /^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/

const ENDPOINT_KEYS: readonly (keyof AppleEndpoints)[] = [
  'gsaService',
  'gsaLookup',
  'authStatus',
  'trustedDevice',
  'validateCode',
  'phoneVerify',
  'phoneSecurityCode',
  'legacyDeviceSecurityCode'
]
const OVERRIDE_KEYS = [
  'endpoints',
  'urlBagClientInfo',
  'defaultIdentity',
  'xcode',
  'developer'
]
const TOP_LEVEL_KEYS = ['schemaVersion', 'version', 'overrides']
const IDENTITY_KEYS = ['clientInfo', 'userAgent']
const XCODE_KEYS = ['appInfo', 'xcodeVersion']
const DEVELOPER_KEYS = [
  'baseUrl',
  'apiBaseUrl',
  'apiUserAgent',
  'clientId',
  'protocolVersion'
]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasOnlyKeys = (
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean => Object.keys(value).every((key) => allowed.includes(key))

const validText = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= maxLength &&
  !hasNonPrintableAscii(value)

const validClientToken = (value: unknown): value is string =>
  typeof value === 'string' && CLIENT_TOKEN.test(value)

const isAppleUrl = (value: unknown): value is string => {
  if (!validText(value, 512)) return false
  try {
    const url = new URL(value)
    const appleHost =
      url.hostname === 'apple.com' || url.hostname.endsWith('.apple.com')

    return (
      url.protocol === 'https:' &&
      appleHost &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}

const objectKeysProblem = (
  value: unknown,
  name: string,
  keys: readonly string[]
): string | undefined => {
  if (!isRecord(value)) return `${name} must be an object`
  if (!hasOnlyKeys(value, keys)) return `${name} has an unknown key`
  return undefined
}

const endpointsProblem = (value: unknown): string | undefined => {
  const problem = objectKeysProblem(value, 'endpoints', ENDPOINT_KEYS)
  if (problem) return problem
  for (const [key, endpoint] of Object.entries(
    value as Record<string, unknown>
  ))
    if (!isAppleUrl(endpoint))
      return `endpoints.${key} must be an HTTPS apple.com URL without credentials, query or fragment`
  return undefined
}

const identityProblem = (value: unknown): string | undefined => {
  const problem = objectKeysProblem(value, 'defaultIdentity', IDENTITY_KEYS)
  if (problem) return problem
  const identity = value as Record<string, unknown>
  if (identity.clientInfo !== undefined && !validText(identity.clientInfo, 512))
    return 'defaultIdentity.clientInfo must be printable text of at most 512 characters'
  if (identity.userAgent !== undefined && !validText(identity.userAgent, 256))
    return 'defaultIdentity.userAgent must be printable text of at most 256 characters'
  return undefined
}

const xcodeProblem = (value: unknown): string | undefined => {
  const problem = objectKeysProblem(value, 'xcode', XCODE_KEYS)
  if (problem) return problem
  const xcode = value as Record<string, unknown>
  if (
    xcode.appInfo !== undefined &&
    (typeof xcode.appInfo !== 'string' ||
      xcode.appInfo.length > 128 ||
      !APP_INFO.test(xcode.appInfo))
  )
    return 'xcode.appInfo must be a reverse-domain app identifier'
  if (xcode.xcodeVersion !== undefined && !validText(xcode.xcodeVersion, 128))
    return 'xcode.xcodeVersion must be printable text of at most 128 characters'
  return undefined
}

const developerProblem = (value: unknown): string | undefined => {
  const problem = objectKeysProblem(value, 'developer', DEVELOPER_KEYS)
  if (problem) return problem
  const developer = value as Record<string, unknown>
  if (
    developer.baseUrl !== undefined &&
    (!isAppleUrl(developer.baseUrl) || !developer.baseUrl.endsWith('/'))
  )
    return 'developer.baseUrl must be an HTTPS apple.com URL ending in /'
  if (
    developer.apiBaseUrl !== undefined &&
    (!isAppleUrl(developer.apiBaseUrl) || !developer.apiBaseUrl.endsWith('/'))
  )
    return 'developer.apiBaseUrl must be an HTTPS apple.com URL ending in /'
  if (
    developer.apiUserAgent !== undefined &&
    !validText(developer.apiUserAgent, 256)
  )
    return 'developer.apiUserAgent must be printable text of at most 256 characters'
  if (developer.clientId !== undefined && !validClientToken(developer.clientId))
    return 'developer.clientId must be a short alphanumeric client token'
  if (
    developer.protocolVersion !== undefined &&
    !validClientToken(developer.protocolVersion)
  )
    return 'developer.protocolVersion must be a short alphanumeric protocol token'
  return undefined
}

const overrideProblem = (
  overrides: Record<string, unknown>
): string | undefined => {
  if (!hasOnlyKeys(overrides, OVERRIDE_KEYS))
    return 'overrides has an unknown key'
  if (overrides.endpoints !== undefined) {
    const problem = endpointsProblem(overrides.endpoints)
    if (problem) return problem
  }
  if (
    overrides.urlBagClientInfo !== undefined &&
    !validText(overrides.urlBagClientInfo, 512)
  )
    return 'urlBagClientInfo must be printable text of at most 512 characters'
  if (overrides.defaultIdentity !== undefined) {
    const problem = identityProblem(overrides.defaultIdentity)
    if (problem) return problem
  }
  if (overrides.xcode !== undefined) {
    const problem = xcodeProblem(overrides.xcode)
    if (problem) return problem
  }
  if (overrides.developer !== undefined)
    return developerProblem(overrides.developer)
  return undefined
}

/** Validates the signed JSON strictly before any of it may influence Apple traffic. */
export const validateRemoteAppleConfig = (
  input: unknown
): RemoteAppleConfigValidation => {
  if (!isRecord(input)) return { ok: false, reason: 'config must be an object' }
  if (!hasOnlyKeys(input, TOP_LEVEL_KEYS))
    return { ok: false, reason: 'config has an unknown key' }
  if (input.schemaVersion !== REMOTE_APPLE_CONFIG_SCHEMA)
    return { ok: false, reason: 'unsupported schemaVersion' }
  if (
    typeof input.version !== 'number' ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1 ||
    input.version > 1_000_000_000
  )
    return { ok: false, reason: 'version must be a positive safe integer' }
  if (!isRecord(input.overrides))
    return { ok: false, reason: 'overrides must be an object' }
  const problem = overrideProblem(input.overrides)
  if (problem) return { ok: false, reason: problem }

  return {
    ok: true,
    config: {
      schemaVersion: REMOTE_APPLE_CONFIG_SCHEMA,
      version: input.version,
      overrides: input.overrides as AppleConfigOverrides
    }
  }
}
