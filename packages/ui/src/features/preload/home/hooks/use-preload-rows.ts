import { skipToken, useQueries } from '@tanstack/react-query'

import type { RemotePlanInstallInput } from '@signet/rpc'
import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { finalBundleIdsOf } from '@ui/features/preload/home/utils/customization.ts'
import {
  clearPlanDownload,
  reportPlanDownload
} from '@ui/features/preload/home/utils/plan-downloads.ts'
import { rowOf } from '@ui/features/preload/home/utils/row-of.ts'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useEngine } from '@ui/hooks/use-engine.ts'
import type { PreloadItem } from '@ui/state/preload/types.ts'

/** The device and Apple ID the apps are planned for, once both can be asked. */
export type PlanTarget = { readonly udid: string; readonly accountId: string }

const progressKey = (input: RemotePlanInstallInput): string =>
  JSON.stringify(queryKeys.planInstall(input))

/**
 * Each app of the list with the Engine's plan for it (`planInstall`, one per app, asked once and cached): what it
 * is, whether the device can run it, the App IDs it needs. Nothing is asked until the device and Apple ID are ready.
 */
export const usePreloadRows = (
  items: readonly PreloadItem[],
  target: PlanTarget | undefined
): readonly PreloadRow[] => {
  const engine = useEngine()
  const plans = useQueries({
    queries: items.map((item) => {
      const input =
        target && item.source ? { ...target, source: item.source } : undefined

      return {
        queryKey: queryKeys.planInstall(input),
        queryFn: input
          ? ({ signal }) => {
              const key = progressKey(input)
              clearPlanDownload(key, true)

              return engine
                .planInstall(input, {
                  signal,
                  onProgress: (progress) => reportPlanDownload(key, progress)
                })
                .finally(() => clearPlanDownload(key))
            }
          : skipToken,
        retry: false
      }
    })
  })

  const rows = items.map((item, index) => {
    const plan = plans[index]
    const input =
      target && item.source ? { ...target, source: item.source } : undefined

    const row = rowOf(
      item,
      {
        data: plan?.data,
        error: plan?.error ?? undefined,
        isPending: plan?.isPending ?? true
      },
      target !== undefined
    )

    return input ? { ...row, downloadKey: progressKey(input) } : row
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
