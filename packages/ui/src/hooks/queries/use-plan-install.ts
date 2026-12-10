import { skipToken, useQuery } from '@tanstack/react-query'

import type { RemotePlanInstallInput } from '@signet/rpc'
import {
  clearPlanDownload,
  planDownloadKey,
  reportPlanDownload
} from '@ui/hooks/queries/plan-downloads.ts'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'

/**
 * A read-only preview of installing one app; it may download a catalog app first, so it runs only when asked.
 * `downloadKey` is the shared key its live byte count is reported under.
 */
export const usePlanInstall = (input: RemotePlanInstallInput | undefined) => {
  const engine = useEngine()
  const downloadKey = input ? planDownloadKey(input) : undefined
  const query = useQuery({
    queryKey: queryKeys.planInstall(input),
    queryFn: input
      ? ({ signal }) => {
          const downloadKey = planDownloadKey(input)
          clearPlanDownload(downloadKey, true)

          return engine
            .planInstall(input, {
              signal,
              onProgress: (progress) =>
                reportPlanDownload(downloadKey, progress)
            })
            .finally(() => clearPlanDownload(downloadKey))
        }
      : skipToken
  })

  return { ...query, downloadKey }
}
