// Startup policy: use a fresh verified cache without touching the network; otherwise give the signed refresh a
// small foreground budget, then open with the cache/defaults; when the refresh finishes it applies to this copy too.
import {
  readAppleConfigCache,
  writeAppleConfigCache
} from '@desktop/main/apple-config/cache.ts'
import {
  APPLE_CONFIG_CACHE_MAX_AGE_MS,
  APPLE_CONFIG_STARTUP_BUDGET_MS
} from '@desktop/main/apple-config/constants.ts'
import { fetchSignedAppleConfig } from '@desktop/main/apple-config/remote.ts'
import type {
  AppleConfigCache,
  AppleConfigDeps,
  AppleConfigResult
} from '@desktop/main/apple-config/types.ts'

const cacheResult = (
  cache: AppleConfigCache,
  source: 'cache' | 'remote'
): AppleConfigResult => ({
  source,
  version: cache.config.version,
  overrides: cache.config.overrides
})

/** Rollback protection: accept a newer version, or the identical bytes of the same version, never anything else. */
const assertRemoteAccepted = (
  remote: AppleConfigCache,
  cached: AppleConfigCache | undefined
): void => {
  if (!cached) return
  if (remote.config.version < cached.config.version)
    throw new Error('remote Apple config is older than the verified cache')
  if (
    remote.config.version === cached.config.version &&
    remote.configText !== cached.configText
  )
    throw new Error('remote Apple config changed without a newer version')
}

const refresh = async (
  deps: AppleConfigDeps,
  cached: AppleConfigCache | undefined
): Promise<AppleConfigResult> => {
  const remote = await fetchSignedAppleConfig(deps)
  const latest = (await readAppleConfigCache(deps.cachePath)) ?? cached
  assertRemoteAccepted(remote, latest)
  try {
    await writeAppleConfigCache(deps.cachePath, remote)
  } catch (error) {
    deps.logger.warn('could not save the signed Apple client configuration', {
      error
    })
  }
  const result = cacheResult(remote, 'remote')
  try {
    deps.onRemote?.(result)
  } catch (error) {
    deps.logger.warn('could not apply the signed Apple client configuration', {
      error
    })
  }

  return result
}

const refreshes = new Map<string, Promise<unknown>>()

/** Only one refresh per cache in this process, so an older slow answer cannot overwrite a newer one. */
const serializedRefresh = async (
  deps: AppleConfigDeps,
  cached: AppleConfigCache | undefined
): Promise<AppleConfigResult> => {
  const previous = refreshes.get(deps.cachePath) ?? Promise.resolve()
  const run = previous.catch(() => {}).then(() => refresh(deps, cached))
  refreshes.set(deps.cachePath, run)
  try {
    return await run
  } finally {
    if (refreshes.get(deps.cachePath) === run) refreshes.delete(deps.cachePath)
  }
}

/** Fetches and verifies the signed configuration now, regardless of cache freshness. */
export const refreshAppleClientConfig = async (
  deps: AppleConfigDeps
): Promise<AppleConfigResult | undefined> => {
  try {
    const cached = await readAppleConfigCache(deps.cachePath)
    const result = await serializedRefresh(deps, cached)
    deps.logger.info('using signed remote Apple client configuration', {
      version: result.version
    })

    return result
  } catch (error) {
    deps.logger.warn('signed Apple client configuration unavailable', { error })

    return undefined
  }
}

const timeout = (
  ms: number
): { promise: Promise<undefined>; cancel: () => void } => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms)
    timer.unref()
  })

  return {
    promise,
    cancel: () => {
      if (timer) clearTimeout(timer)
    }
  }
}

/** The configuration overrides for this launch, or none for the built-in defaults. */
export const loadAppleClientConfig = async (
  deps: AppleConfigDeps
): Promise<AppleConfigResult> => {
  const cached = await readAppleConfigCache(deps.cachePath)
  const now = (deps.now ?? Date.now)()
  if (
    cached &&
    now >= cached.fetchedAt &&
    now - cached.fetchedAt < APPLE_CONFIG_CACHE_MAX_AGE_MS
  )
    return cacheResult(cached, 'cache')

  const attempted = serializedRefresh(deps, cached).catch((error: unknown) => {
    deps.logger.warn('signed Apple client configuration unavailable', { error })
    return undefined
  })
  const budget = deps.startupBudgetMs ?? APPLE_CONFIG_STARTUP_BUDGET_MS
  const startupTimeout = timeout(budget)
  const result = await Promise.race([attempted, startupTimeout.promise])
  startupTimeout.cancel()
  if (result) {
    if (result.source === 'remote')
      deps.logger.info('using signed remote Apple client configuration', {
        version: result.version
      })
    return result
  }

  deps.logger.info(
    'signed Apple client configuration is still loading; using existing configuration',
    { cached: cached !== undefined, version: cached?.config.version }
  )
  return cached ? cacheResult(cached, 'cache') : { source: 'default' as const }
}
