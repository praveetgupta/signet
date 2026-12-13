// The verified signed configuration cache. It is not secret, but it is written atomically and validated before use.
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import { APPLE_CONFIG_CACHE_MAX_BYTES } from '@desktop/main/apple-config/constants.ts'
import type { AppleConfigCache } from '@desktop/main/apple-config/types.ts'
import {
  REMOTE_APPLE_CONFIG_MAX_BYTES,
  validateRemoteAppleConfig
} from '@signet/apple'
import { utf8Encode } from '@signet/kernel'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Parses cache JSON, returning undefined for anything malformed, oversized or internally inconsistent. */
export const parseAppleConfigCache = (
  input: unknown
): AppleConfigCache | undefined => {
  if (!isRecord(input)) return undefined
  if (
    typeof input.fetchedAt !== 'number' ||
    !Number.isFinite(input.fetchedAt) ||
    input.fetchedAt < 0
  )
    return undefined
  if (
    typeof input.configText !== 'string' ||
    input.configText.length === 0 ||
    utf8Encode(input.configText).byteLength > REMOTE_APPLE_CONFIG_MAX_BYTES ||
    !isRecord(input.bundle)
  )
    return undefined
  try {
    const validation = validateRemoteAppleConfig(
      JSON.parse(input.configText) as unknown
    )
    if (!validation.ok) return undefined

    return {
      fetchedAt: input.fetchedAt,
      configText: input.configText,
      bundle: input.bundle,
      config: validation.config
    }
  } catch {
    return undefined
  }
}

export const readAppleConfigCache = async (
  path: string
): Promise<AppleConfigCache | undefined> => {
  try {
    const info = await stat(path)
    if (!info.isFile() || info.size > APPLE_CONFIG_CACHE_MAX_BYTES)
      return undefined
    return parseAppleConfigCache(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return undefined
  }
}

/** Replaces the cache atomically: a crash may leave a temporary file, never half a cache. */
export const writeAppleConfigCache = async (
  path: string,
  cache: AppleConfigCache
): Promise<void> => {
  const serialized = JSON.stringify({
    fetchedAt: cache.fetchedAt,
    configText: cache.configText,
    bundle: cache.bundle
  })
  if (utf8Encode(serialized).byteLength > APPLE_CONFIG_CACHE_MAX_BYTES)
    throw new RangeError('Apple config cache is too large')
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${globalThis.crypto.randomUUID()}.tmp`
  try {
    await writeFile(temporary, serialized, { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}
