import { useEffect, useRef, useState } from 'react'

import { useAppActions } from '@ui/features/apps/hooks/use-app-actions.ts'
import { useApps } from '@ui/features/apps/hooks/use-apps.ts'
import type { AppView } from '@ui/features/apps/types.ts'
import { dueAt } from '@ui/features/apps/utils/expiry.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import { isRunActive } from '@ui/state/active-run/run-view.ts'
import {
  autoRefreshAttemptKey,
  canAutoRefreshAttempt,
  nextAutoRefreshRetryAt,
  recordAutoRefreshAttempt
} from '@ui/state/auto-refresh/attempts.ts'
import type { AutoRefreshAttempt } from '@ui/state/auto-refresh/types.ts'

/** setTimeout's longest delay; a later wake-up is split. */
const MAX_TIMER_MS = 2_147_483_647

const keyOf = (view: AppView, scope: string) =>
  autoRefreshAttemptKey(`${scope}:${view.app.bundleId}`, view.app.expiresAt)

/**
 * Refreshes apps by themselves while Signet is open: when automatic refresh is on, the device and Apple ID are
 * there and no install runs, the apps inside the refresh window are refreshed in one run. No polling: one timer
 * wakes it when the next app enters the window or a bounded retry becomes due, and new data (a device plugged
 * in, a run ended) wakes it too. An app is tried at most three times for one expiry (immediately, after six
 * hours, then after twelve), so a passing failure is not final but a persistent one does not loop.
 */
export const useAutoRefresh = () => {
  const { device, account, settings, managed, due } = useApps()
  const { run } = useRun()
  const { refresh } = useAppActions()
  const { backgroundMode, logger } = useUiServices()
  const tried = useRef(new Map<string, AutoRefreshAttempt>())
  // Waking re-renders: the next due time is worked out again, and with it the next timer.
  const [, setWake] = useState(0)
  const isBusy = isRunActive(run?.view)
  const canRun = settings.isOn && device?.isConnected && account && !isBusy
  const nowMs = Date.now()
  // Backoff is per device and Apple ID: choosing another one is a new situation, not a reason to keep waiting.
  const scope = `${device?.udid ?? 'no-device'}:${account?.id ?? 'no-account'}`
  const fresh = due.filter((view) =>
    canAutoRefreshAttempt(tried.current.get(keyOf(view, scope)), nowMs)
  )

  useEffect(() => {
    if (!canRun || fresh.length === 0) return
    void refresh(fresh, {
      automatic: true,
      onAttempt: () => {
        const startedAt = Date.now()
        for (const view of fresh) {
          const key = keyOf(view, scope)
          tried.current.set(
            key,
            recordAutoRefreshAttempt(tried.current.get(key), startedAt)
          )
        }
      }
    })
  }, [canRun, fresh, refresh, scope])

  // An automatic run must never wait unseen: whatever question it reaches brings the window forward once.
  const waitingForAnswer =
    run?.kind === 'apps' &&
    run.automatic === true &&
    run.view.status === 'waiting'
  useEffect(() => {
    if (!waitingForAnswer || backgroundMode?.reveal === undefined) return
    backgroundMode.reveal().catch((error: unknown) =>
      logger.warn('could not reveal Signet for an automatic-refresh question', {
        error
      })
    )
  }, [waitingForAnswer, backgroundMode, logger])

  // Wake up when the next app enters the refresh window, or when a failed try may be made again.
  const next = managed
    .flatMap((view) =>
      view.app.expiresAt ? [dueAt(view.app.expiresAt, settings.daysBefore)] : []
    )
    .filter((at) => at > Date.now())
    .sort((a, b) => a - b)[0]

  const retry = due
    .map((view) =>
      nextAutoRefreshRetryAt(tried.current.get(keyOf(view, scope)), nowMs)
    )
    .filter((at): at is number => at !== undefined)
    .sort((a, b) => a - b)[0]
  const wakeAt = [next, retry]
    .filter((at): at is number => at !== undefined)
    .sort((a, b) => a - b)[0]

  useEffect(() => {
    if (wakeAt === undefined || !settings.isOn) return

    let timer: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      const left = wakeAt - Date.now()
      if (left <= 0) {
        setWake((count) => count + 1)
        return
      }
      // A paid team's refresh can be months away, beyond one setTimeout; each chunk re-arms the next.
      timer = setTimeout(arm, Math.min(MAX_TIMER_MS, left))
    }
    arm()

    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [wakeAt, settings.isOn])
}
