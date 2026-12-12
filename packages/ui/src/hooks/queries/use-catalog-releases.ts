import { useQuery } from '@tanstack/react-query'

import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'

/** A catalog app's current release on each of its channels (its details), read when they open. */
export const useCatalogReleases = (
  appId: string,
  channel?: 'stable' | 'nightly'
) => {
  const engine = useEngine()

  return useQuery({
    queryKey: queryKeys.catalogReleases(appId, channel),
    queryFn: ({ signal }) => engine.catalogReleases(appId, channel, signal),
    retry: false
  })
}
