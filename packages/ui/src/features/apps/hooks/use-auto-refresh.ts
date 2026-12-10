import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAppActions } from '@ui/features/apps/hooks/use-app-actions.ts'
import { useApps } from '@ui/features/apps/hooks/use-apps.ts'
import type { AppView } from '@ui/features/apps/types.ts'
import { automaticAttention } from '@ui/features/apps/utils/attention.ts'
import { dueAt } from '@ui/features/apps/utils/expiry.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import { useWindowFocus } from '@ui/hooks/use-window-focus.ts'
import { isRunActive } from '@ui/state/active-run/run-view.ts'
import {
  autoRefreshAttemptKey,
  canAutoRefreshAttempt,
  isFinalAutoRefreshAttempt,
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
 * there and no install runs, the apps inside the refresh window are refreshed; apps signed by different teams use
 * separate queued runs. No polling: one timer
 * wakes it when the next app enters the window or a bounded retry becomes due, and new data (a device plugged
 * in, a run ended) wakes it too. An app is tried at most three times for one expiry (immediately, after six
 * hours, then after twelve), so a passing failure is not final but a persistent one does not loop. The final
 * failure is shown instead of staying behind the tray.
 */
export const useAutoRefresh = () => {
  const { device, account, settings, managed, due } = useApps()
  const { run } = useRun()
  const { refresh } = useAppActions()
  const { backgroundMode, logger, notifications } = useUiServices()
  const { t } = useTranslation()
  const focused = useWindowFocus()
  const questionTitle = t('apps.auto.notifyQuestion.title')
  const questionBody = t('apps.auto.notifyQuestion.body')
  const failedTitle = t('apps.auto.notifyFailed.title')
  const failedBody = t('apps.auto.notifyFailed.body')
  const tried = useRef(new Map<string, AutoRefreshAttempt>())
  const automaticFinalAttempts = useRef(new Set<string>())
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
      isFinalAttempt: (view) =>
        isFinalAutoRefreshAttempt(tried.current.get(keyOf(view, scope))),
      onAttempt: (attempted) => {
        const startedAt = Date.now()
        let final = false
        for (const view of attempted) {
          const key = keyOf(view, scope)
          const attempt = tried.current.get(key)
          final = final || isFinalAutoRefreshAttempt(attempt)
          tried.current.set(key, recordAutoRefreshAttempt(attempt, startedAt))
        }
        const teamId = attempted[0]?.app.teamId
        if (teamId !== undefined) {
          if (final) automaticFinalAttempts.current.add(teamId)
          else automaticFinalAttempts.current.delete(teamId)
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
    if (!waitingForAnswer) return
    void automaticAttention({
      focused,
      input: {
        kind: 'automatic-refresh-question',
        title: questionTitle,
        body: questionBody
      },
      notifications,
      backgroundMode,
      logger
    })
  }, [
    waitingForAnswer,
    focused,
    questionTitle,
    questionBody,
    notifications,
    backgroundMode,
    logger
  ])

  // The first failures can be passing network/device trouble and are retried quietly. When the bounded tries are
  // spent, the existing failure and its recovery must not stay behind the tray while the app expires.
  const automaticFailedTeam =
    run?.kind === 'apps' &&
    run.automatic === true &&
    run.view.status === 'failed'
      ? run.input.teamId
      : undefined
  const automaticFailed =
    automaticFailedTeam !== undefined &&
    automaticFinalAttempts.current.has(automaticFailedTeam)
  useEffect(() => {
    if (!automaticFailed || automaticFailedTeam === undefined) return
    automaticFinalAttempts.current.delete(automaticFailedTeam)
    logger.warn(
      'automatic refresh failed on its final retry; getting attention'
    )
    void automaticAttention({
      focused,
      input: {
        kind: 'automatic-refresh-failed',
        title: failedTitle,
        body: failedBody
      },
      notifications,
      backgroundMode,
      logger
    })
  }, [
    automaticFailed,
    automaticFailedTeam,
    focused,
    failedTitle,
    failedBody,
    notifications,
    backgroundMode,
    logger
  ])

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
