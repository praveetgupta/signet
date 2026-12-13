// Fetches the signed configuration and verifies both its bytes and the exact GitHub Actions identity that signed them.
import { Buffer } from 'node:buffer'

import { verify } from 'sigstore'

import {
  APPLE_CONFIG_BUNDLE_URL,
  APPLE_CONFIG_FETCH_TIMEOUT_MS,
  APPLE_CONFIG_URL,
  APPLE_CONFIG_WORKFLOW
} from '@desktop/main/apple-config/constants.ts'
import type {
  AppleConfigCache,
  AppleConfigDeps
} from '@desktop/main/apple-config/types.ts'
import { SIGSTORE_ISSUER } from '@desktop/main/updates/constants.ts'
import {
  REMOTE_APPLE_CONFIG_MAX_BYTES,
  validateRemoteAppleConfig
} from '@signet/apple'
import { readBody, utf8Decode } from '@signet/kernel'

const SIGNATURE_BUNDLE_MAX_BYTES = 96 * 1024

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fetchBytes = async (
  deps: AppleConfigDeps,
  url: string,
  maxBytes: number
): Promise<Uint8Array> => {
  const response = await deps.http.request({
    method: 'GET',
    url,
    signal: AbortSignal.timeout(APPLE_CONFIG_FETCH_TIMEOUT_MS)
  })
  if (response.status < 200 || response.status >= 300)
    throw new Error(`Apple config answered HTTP ${response.status}`)

  return readBody(response, maxBytes)
}

export const fetchSignedAppleConfig = async (
  deps: AppleConfigDeps
): Promise<AppleConfigCache> => {
  const [configBytes, bundleBytes] = await Promise.all([
    fetchBytes(deps, APPLE_CONFIG_URL, REMOTE_APPLE_CONFIG_MAX_BYTES),
    fetchBytes(deps, APPLE_CONFIG_BUNDLE_URL, SIGNATURE_BUNDLE_MAX_BYTES)
  ])
  const configText = utf8Decode(configBytes)
  const validation = validateRemoteAppleConfig(JSON.parse(configText))
  if (!validation.ok)
    throw new Error(`Apple config is invalid: ${validation.reason}`)
  const bundle: unknown = JSON.parse(utf8Decode(bundleBytes))
  if (!isRecord(bundle))
    throw new Error('Apple config signature is not an object')
  const verifyBundle = deps.verifyBundle ?? verify
  const data = Buffer.from(
    configBytes.buffer,
    configBytes.byteOffset,
    configBytes.byteLength
  )
  await verifyBundle(bundle as Parameters<typeof verify>[0], data, {
    certificateIssuer: SIGSTORE_ISSUER,
    certificateIdentityURI: APPLE_CONFIG_WORKFLOW,
    tufCachePath: deps.tufCachePath
  })

  return {
    fetchedAt: (deps.now ?? Date.now)(),
    configText,
    bundle,
    config: validation.config
  }
}
