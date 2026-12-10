import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'

/** The host's download-cache size, or null when the host cannot manage it. */
export const useDownloadCache = () => {
  const engine = useEngine()

  return useQuery({
    queryKey: queryKeys.downloadCache,
    queryFn: () => engine.downloadCache()
  })
}

/** Empties the host's download cache and then measures it again. */
export const useClearDownloadCache = () => {
  const engine = useEngine()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => engine.clearDownloadCache(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.downloadCache })
  })
}
