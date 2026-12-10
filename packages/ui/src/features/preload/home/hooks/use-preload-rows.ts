import { skipToken, useQueries } from '@tanstack/react-query'

import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'
import { rowOf } from '@ui/features/preload/home/utils/row-of.ts'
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
  const plans = useQueries({
    queries: items.map((item) => {
      const input =
        target && item.source ? { ...target, source: item.source } : undefined

      return {
        queryKey: queryKeys.planInstall(input),
        queryFn: input ? () => engine.planInstall(input) : skipToken,
        retry: false
      }
    })
  })

  const rows = items.map((item, index) => {
    const plan = plans[index]

    return rowOf(
      item,
      {
        data: plan?.data,
        error: plan?.error ?? undefined,
        isPending: plan?.isPending ?? true
      },
      target !== undefined
    )
  })
  const finalIds = rows.map((row) =>
    row.status === 'ready'
      ? (customizationOf(row.item.source)?.bundleId ??
        row.plan?.identity.newMainBundleId)
      : undefined
  )
  const duplicated = new Set(
    finalIds.filter(
      (bundleId, index) =>
        bundleId !== undefined && finalIds.indexOf(bundleId) !== index
    )
  )

  return rows.map((row, index) => {
    const bundleId = finalIds[index]
    if (!bundleId || !duplicated.has(bundleId)) return row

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
