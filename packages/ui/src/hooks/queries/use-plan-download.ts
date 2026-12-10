import { useCallback, useSyncExternalStore } from 'react'

import {
  planDownload,
  watchPlanDownload
} from '@ui/hooks/queries/plan-downloads.ts'

const nothing = () => () => {}

/** One plan's inspection-download bytes; only subscribers redraw when the Engine reports another count. */
export const usePlanDownload = (key: string | undefined) => {
  const subscribe = useCallback(
    (listener: () => void) =>
      key ? watchPlanDownload(key, listener) : nothing(),
    [key]
  )
  const snapshot = useCallback(
    () => (key ? planDownload(key) : undefined),
    [key]
  )

  return useSyncExternalStore(subscribe, snapshot, () => undefined)
}
