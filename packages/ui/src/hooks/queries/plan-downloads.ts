import { hashKey } from '@tanstack/react-query'

import type { RemotePlanInstallInput } from '@signet/rpc'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import type { PlanDownloadProgress } from '@ui/services/engine/types.ts'

const downloads = new Map<string, PlanDownloadProgress>()
const listeners = new Map<string, Set<() => void>>()

/** The stable key a plan query and its live download share. */
export const planDownloadKey = (input: RemotePlanInstallInput): string =>
  hashKey(queryKeys.planInstall(input))

/**
 * The latest inspection-download byte count under a plan query's key. Kept outside React so one byte update
 * redraws only the part showing it.
 */
export const reportPlanDownload = (
  key: string,
  progress: PlanDownloadProgress
): void => {
  downloads.set(key, progress)
  for (const listener of listeners.get(key) ?? []) listener()
}

export const clearPlanDownload = (key: string, notify = false): void => {
  const had = downloads.delete(key)
  if (notify && had) for (const listener of listeners.get(key) ?? []) listener()
}

export const planDownload = (key: string): PlanDownloadProgress | undefined =>
  downloads.get(key)

export const watchPlanDownload = (
  key: string,
  listener: () => void
): (() => void) => {
  const current = listeners.get(key) ?? new Set<() => void>()
  current.add(listener)
  listeners.set(key, current)

  return () => {
    current.delete(listener)
    if (current.size === 0) listeners.delete(key)
  }
}
