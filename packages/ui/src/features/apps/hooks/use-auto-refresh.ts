import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAppActions } from '@ui/features/apps/hooks/use-app-actions.ts'
import { useApps } from '@ui/features/apps/hooks/use-apps.ts'
import type { AppView } from '@ui/features/apps/types.ts'
import { automaticAttention } from '@ui/features/apps/utils/attention.ts'
import { canRetryAutomatically } from '@ui/features/apps/utils/automatic-retry.ts'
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
  recordAutoRefreshAttempt,
  stopAutoRefreshRetry
} from '@ui/state/auto-refresh/attempts.ts'
import type { AutoRefreshAttempt } from '@ui/state/auto-refresh/types.ts'

/** setTimeout's longest delay; a later wake-up is split. */
const MAX_TIMER_MS = 2_147_483_647

const keyOf = (view: AppView, scope: string) =>
  autoRefreshAttemptKey(`${scope}:${view.app.bundleId}`, view.app.expiresAt)

/** Team-less profiles still need one stable retry/attention bucket. */
const automaticTeamKey = (teamId: string | undefined): string =>
  teamId ?? 'unknown-team'

type AutomaticRunAttempt = {
  readonly teamKey: string
  readonly keys: readonly string[]
  /** Whether the run this target started was the bounded final try when it was reserved. */
  readonly final: boolean
}

/**
 * Refreshes apps by themselves while Signet is open: when automatic refresh is on, the device and Apple ID are
 * there and no install runs, the apps inside the refresh window are refreshed; apps signed by different teams use
 * separate queued runs. No polling: one timer
 * wakes it when the next app enters the window or a bounded retry becomes due, and new data (a device plugged
 * in, a run ended) wakes it too. A failure that can plausibly clear by itself is tried at most three times for one
 * expiry (immediately, after six hours, then after twelve); one that needs the user is shown at once instead of
 * retried silently. The final failure of a retryable one is shown too, instead of staying behind the tray.
 */
export const useAutoRefresh = () => {
  const { device, account, settings, managed, due } = useApps()
  const { run } = useRun()
  const { refresh } = useAppActions()
  const { backgroundMode, logger, notifications } = useUiServices()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const focused = useWindowFocus()
  const questionTitle = t('apps.auto.notifyQuestion.title')
  const questionBody = t('apps.auto.notifyQuestion.body')
  const failedTitle = t('apps.auto.notifyFailed.title')
  const failedBody = t('apps.auto.notifyFailed.body')
  const tried = useRef(new Map<string, AutoRefreshAttempt>())
  const automaticRunAttempts = useRef(
    new WeakMap<object, AutomaticRunAttempt>()
  )
  const automaticFailureAttention = useRef(new Set<string>())
  // Waking re-renders: the next due time is worked out again, and with it the next timer.
  const [, setWake] = useState(0)
  const isBusy = isRunActive(run?.view)
  const canRun = settings.isOn && device?.isConnected && account && !isBusy
  const nowMs = Date.now()
  // Backoff is per device and Apple ID: choosing another one is a new situation, not a reason to keep waiting.
  const scope = `${device?.udid ?? 'no-device'}:${account?.id ?? 'no-account'}`
  const surfaceFailure = useCallback(
    ({
      teamKey,
      keys,
      retryable
    }: {
      readonly teamKey: string
      readonly keys: readonly string[]
      readonly retryable: boolean
    }) => {
      if (automaticFailureAttention.current.has(teamKey)) return
      automaticFailureAttention.current.add(teamKey)
      if (!retryable) {
        for (const key of keys) tried.current.set(key, stopAutoRefreshRetry())
        // Recompute the wake timer: no backoff remains for the apps this run cannot refresh.
        setWake((count) => count + 1)
      }
      logger.warn(
        retryable
          ? 'automatic refresh failed on its final retry; getting attention'
          : 'automatic refresh cannot succeed by waiting; getting attention'
      )
      // Failure details live on Apps. Put a hidden or backgrounded window there before it is shown; never yank a
      // focused user away from another page.
      if (!focused) void navigate({ to: '/apps' })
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
    },
    [
      focused,
      navigate,
      failedTitle,
      failedBody,
      notifications,
      backgroundMode,
      logger
    ]
  )
  const automaticRunAttempt =
    run?.kind === 'apps' && run.automatic === true
      ? automaticRunAttempts.current.get(run.input)
      : undefined
  const automaticFailure =
    run?.kind === 'apps' &&
    run.automatic === true &&
    run.view.status === 'failed' &&
    run.view.failure !== undefined
      ? {
          teamKey:
            automaticRunAttempt?.teamKey ?? automaticTeamKey(run.input.teamId),
          keys: automaticRunAttempt?.keys ?? [],
          final: automaticRunAttempt?.final === true,
          error: run.view.failure.error
        }
      : undefined
  const automaticRetryable =
    automaticFailure !== undefined &&
    canRetryAutomatically(automaticFailure.error)
  // Even before the failure effect below has spent these attempts, a woken timer must not start a retry
  // for a failure this render can already tell waiting cannot fix.
  const blockedKeys = new Set(
    automaticFailure !== undefined && !automaticRetryable
      ? automaticFailure.keys
      : undefined
  )
  const fresh = due.filter((view) => {
    const key = keyOf(view, scope)

    return (
      !blockedKeys.has(key) &&
      canAutoRefreshAttempt(tried.current.get(key), nowMs)
    )
  })

  useEffect(() => {
    if (!canRun || fresh.length === 0) return
    void refresh(fresh, {
      automatic: true,
      isFinalAttempt: (view) =>
        isFinalAutoRefreshAttempt(tried.current.get(keyOf(view, scope))),
      onAttempt: (attempted, target) => {
        const startedAt = Date.now()
        let final = false
        const keys: string[] = []
        for (const view of attempted) {
          const key = keyOf(view, scope)
          keys.push(key)
          const attempt = tried.current.get(key)
          final = final || isFinalAutoRefreshAttempt(attempt)
          tried.current.set(key, recordAutoRefreshAttempt(attempt, startedAt))
        }
        const teamKey = automaticTeamKey(attempted[0]?.app.teamId)
        automaticRunAttempts.current.set(target, { teamKey, keys, final })
        automaticFailureAttention.current.delete(teamKey)
      },
      onFailure: (target, error) => {
        const attempt = automaticRunAttempts.current.get(target)
        if (!attempt || canRetryAutomatically(error)) return
        // The caller has already shown Signet so the coming run can explain the failure. Remember that attention
        // and spend the backoff here: the run's own failure must not notify again or retry silently.
        automaticFailureAttention.current.add(attempt.teamKey)
        for (const key of attempt.keys)
          tried.current.set(key, stopAutoRefreshRetry())
        setWake((count) => count + 1)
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

  // Passing network/device trouble is retried quietly. A failure waiting cannot fix—and the final failure of one
  // that can—is surfaced instead of staying behind the tray while the app expires.
  const automaticFailedTeam = automaticFailure?.teamKey
  const automaticFailed =
    automaticFailure !== undefined &&
    automaticFailedTeam !== undefined &&
    !automaticFailureAttention.current.has(automaticFailedTeam) &&
    (!automaticRetryable || automaticFailure.final)
  useEffect(() => {
    if (!automaticFailed || automaticFailedTeam === undefined) return
    surfaceFailure({
      teamKey: automaticFailedTeam,
      keys: automaticFailure?.keys ?? [],
      retryable: automaticRetryable
    })
  }, [
    automaticFailed,
    automaticFailedTeam,
    automaticRetryable,
    automaticFailure?.keys,
    surfaceFailure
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
