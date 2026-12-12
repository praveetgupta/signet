import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'

import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'
import type {
  CatalogRelease,
  Channel,
  InstalledApp
} from '@ui/services/engine/types.ts'

/** Catalog updates are checked at most this often; every check asks GitHub about one release. Six hours keeps
 * routine browsing well under GitHub’s unauthenticated rate limit without making updates wait for a restart. */
export const CATALOG_UPDATE_STALE_TIME_MS = 6 * 60 * 60 * 1000

type CatalogOrigin = {
  readonly key: string
  readonly appId: string
  readonly channel: Channel | undefined
  readonly bundleIds: string[]
}

const catalogOriginsOf = (apps: readonly InstalledApp[]): CatalogOrigin[] => {
  const origins = new Map<string, CatalogOrigin>()

  for (const app of apps) {
    const origin = app.marker?.origin ?? app.record?.origin
    if (origin?.kind !== 'catalog') continue

    const key = `${origin.appId}:${origin.channel ?? 'recommended'}`
    const entry = origins.get(key) ?? {
      key,
      appId: origin.appId,
      channel: origin.channel,
      bundleIds: []
    }
    if (!entry.bundleIds.includes(app.bundleId))
      entry.bundleIds.push(app.bundleId)
    origins.set(key, entry)
  }

  return [...origins.values()]
}

/**
 * The latest release on the channel each installed catalog app came from, keyed by its installed bundle id. Only
 * installed apps are looked up: asking release hosts about the whole catalog on every visit would hit rate limits.
 */
export const useCatalogUpdateReleases = (
  apps: readonly InstalledApp[]
): ReadonlyMap<string, CatalogRelease> => {
  const engine = useEngine()
  const origins = useMemo(() => catalogOriginsOf(apps), [apps])
  const queries = useQueries({
    queries: origins.map((origin) => ({
      queryKey: queryKeys.catalogReleases(origin.appId, origin.channel),
      queryFn: ({ signal }) =>
        engine.catalogReleases(origin.appId, origin.channel, signal),
      retry: false,
      staleTime: CATALOG_UPDATE_STALE_TIME_MS,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false
    }))
  })

  const releases = new Map<string, CatalogRelease>()
  for (const [index, origin] of origins.entries()) {
    const release = queries[index]?.data?.[0]
    if (release)
      for (const bundleId of origin.bundleIds) releases.set(bundleId, release)
  }

  return releases
}
