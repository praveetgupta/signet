import { useQueries } from '@tanstack/react-query'

import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { finalBundleIdsOf } from '@ui/features/preload/home/utils/customization.ts'
import { rowOf } from '@ui/features/preload/home/utils/row-of.ts'
import {
  clearPlanDownload,
  planDownloadKey,
  reportPlanDownload
} from '@ui/hooks/queries/plan-downloads.ts'
import { dedupePlanInputs } from '@ui/hooks/queries/plan-inputs.ts'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'
import type { PreloadItem } from '@ui/state/preload/types.ts'

/** The device and Apple ID the apps are planned for, once both can be asked. */
export type PlanTarget = { readonly udid: string; readonly accountId: string }

/**
 * Each app of the list with the Engine's plan for it (`planInstall`, one per app, asked once and cached): what it
 * is, whether the device can run it, the App IDs it needs. Nothing is asked until the device and Apple ID are ready.
 */
export const usePreloadRows = (
  items: readonly PreloadItem[],
  target: PlanTarget | undefined
): readonly PreloadRow[] => {
  const engine = useEngine()
  const inputs = items.map((item) =>
    target && item.source ? { ...target, source: item.source } : undefined
  )
  const deduped = dedupePlanInputs(inputs)
  const plans = useQueries({
    queries: deduped.inputs.map((input) => ({
      queryKey: queryKeys.planInstall(input),
      queryFn: ({ signal }) => {
        const key = planDownloadKey(input)
        clearPlanDownload(key, true)

        return engine
          .planInstall(input, {
            signal,
            onProgress: (progress) => reportPlanDownload(key, progress)
          })
          .finally(() => clearPlanDownload(key))
      },
      retry: false
    }))
  })

  const rows = items.map((item, index) => {
    const planIndex = deduped.indexes[index] ?? -1
    const plan = planIndex >= 0 ? plans[planIndex] : undefined
    const input = inputs[index]

    const row = rowOf(
      item,
      {
        data: plan?.data,
        error: plan?.error ?? undefined,
        isPending: plan?.isPending ?? true
      },
      target !== undefined
    )

    return input ? { ...row, downloadKey: planDownloadKey(input) } : row
  })
  const finalIds = rows.map((row) =>
    row.status === 'ready' ? finalBundleIdsOf(row) : []
  )
  const owners = new Map<string, Set<number>>()
  finalIds.forEach((bundleIds, index) => {
    for (const bundleId of bundleIds) {
      const rowsUsing = owners.get(bundleId) ?? new Set<number>()
      rowsUsing.add(index)
      owners.set(bundleId, rowsUsing)
    }
  })

  return rows.map((row, index) => {
    const collides = (finalIds[index] ?? []).some(
      (bundleId) => (owners.get(bundleId)?.size ?? 0) > 1
    )
    if (!collides) return row

    return {
      ...row,
      status: 'problem',
      problem: {
        kind: 'message',
        key: 'preload.problem.duplicateIdentity'
      }
    }
  })
}
