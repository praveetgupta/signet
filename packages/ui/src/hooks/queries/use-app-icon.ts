import { useQuery } from '@tanstack/react-query'

import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'

/** How long a decorative app icon is reused; remote icons can change, but never need live freshness. */
const ICON_CACHE_TIME_MS = 60 * 60 * 1000

/** A validated raster icon as a data URL; `null` when unavailable so TanStack never caches `undefined`. */
export const useAppIcon = (url: string | undefined) => {
  const engine = useEngine()

  return useQuery({
    queryKey: queryKeys.appIcon(url),
    queryFn: async ({ signal }) =>
      (await engine.appIcon(url ?? '', signal)) ?? null,
    enabled: url !== undefined,
    staleTime: ICON_CACHE_TIME_MS,
    gcTime: ICON_CACHE_TIME_MS
  })
}
