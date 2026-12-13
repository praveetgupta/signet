// Apple's URL bag (GsService2/lookup) names the endpoints Apple wants clients to use (`gsService`,
// `trustedDeviceSecondaryAuth`, `validateCode`, `midStartProvisioning`, …). Using it instead of fixed URLs means
// an endpoint move on Apple's side needs no release. Fetched once per immutable configuration snapshot with a fixed
// macOS identity (other identities can be handed a different bag); the config URLs are the fallback.

import type { AppleConfig } from '@apple/domain/types.ts'
import { PLIST_CONTENT_TYPE } from '@apple/infrastructure/apple-headers.ts'
import { fetchApple } from '@apple/infrastructure/http.ts'
import { parseApplePlist } from '@apple/infrastructure/plist-diagnostics.ts'
import type { UrlBag, UrlBagCache } from '@apple/infrastructure/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import { compact, ErrorCode, isPlistDict, SignetError } from '@signet/kernel'

// The key includes the immutable configuration snapshot: replacing it must not reuse a bag fetched with the old identity.
const bags = new WeakMap<AppleDeps, WeakMap<AppleConfig, UrlBagCache>>()

const cacheFor = (deps: AppleDeps): UrlBagCache => {
  const config = deps.config
  let perDeps = bags.get(deps)
  if (!perDeps) {
    perDeps = new WeakMap()
    bags.set(deps, perDeps)
  }
  let cache = perDeps.get(config)
  if (!cache) {
    cache = { inFlight: undefined, resolved: undefined }
    perDeps.set(config, cache)
  }

  return cache
}

const fetchBag = async (
  deps: AppleDeps,
  signal?: AbortSignal
): Promise<UrlBag> => {
  const response = await fetchApple(deps, deps.config.endpoints.gsaLookup, {
    headers: {
      'User-Agent': deps.config.defaultIdentity.userAgent,
      'X-Mme-Client-Info': deps.config.urlBagClientInfo,
      Accept: PLIST_CONTENT_TYPE
    },
    ...compact({ signal })
  })
  const value = parseApplePlist(response.body, 'URL bag')
  const urls =
    isPlistDict(value) && isPlistDict(value.urls) ? value.urls : undefined
  if (!urls)
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: 'URL bag has no urls'
    })
  const bag: Record<string, string> = {}
  for (const [key, url] of Object.entries(urls))
    if (typeof url === 'string') bag[key] = url
  return bag
}

export const urlBag = (deps: AppleDeps): Promise<UrlBag> => {
  const cache = cacheFor(deps)
  if (cache.resolved) return Promise.resolve(cache.resolved)
  if (cache.inFlight) return cache.inFlight
  const bag = fetchBag(deps).then((urls) => {
    cache.resolved = urls
    return urls
  })
  cache.inFlight = bag
  bag.catch(() => {
    if (cache.inFlight === bag) cache.inFlight = undefined
  })

  return bag
}

/** The URL Apple names for `key`, or `fallback` when the bag does not have it (or cannot be fetched). */
export const bagUrl = async (
  deps: AppleDeps,
  key: string,
  fallback?: string,
  signal?: AbortSignal
): Promise<string> => {
  try {
    // A cancelled lookup cannot share the global in-flight cache: cancelling it would also cancel every other
    // caller. A resolved bag is only data, though, and the first caller-scoped answer joins that cache.
    const cache = cacheFor(deps)
    let urls = cache.resolved
    if (!urls && signal) {
      urls = await fetchBag(deps, signal)
      cache.resolved = urls
    }
    urls ??= await urlBag(deps)
    const url = urls[key]
    if (url) return url
  } catch (error) {
    if (!fallback || signal?.aborted) throw error
    deps.logger.warn('URL bag unavailable; using the built-in endpoint', {
      key,
      cause: error
    })
  }
  if (!fallback)
    throw new SignetError(ErrorCode.AppleProtocolError, {
      message: `URL bag has no ${key}`
    })
  return fallback
}
