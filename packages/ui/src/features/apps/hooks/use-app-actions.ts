import { useIsMutating, useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { ErrorCode, SignetError } from '@signet/kernel'
import { REFRESH_PLAN_KEY } from '@ui/features/apps/constants.ts'
import type {
  AppView,
  RefreshOptions,
  RefreshTarget
} from '@ui/features/apps/types.ts'
import { automaticAttention } from '@ui/features/apps/utils/attention.ts'
import { canRetryAutomatically } from '@ui/features/apps/utils/automatic-retry.ts'
import { refreshBatch } from '@ui/features/apps/utils/refresh-batch.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { useActiveAccount, useDeviceInUse } from '@ui/hooks/use-selection.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import type { AppSource } from '@ui/services/engine/types.ts'

const needsInteractiveSignIn = (error: unknown): boolean =>
  error instanceof SignetError &&
  error.code === ErrorCode.SessionExpired &&
  (error.data?.needs === 'needs_password' || error.data?.needs === 'needs_code')

const customizationOf = (view: AppView) =>
  view.app.record?.customize ?? view.app.marker?.customize

/** Refresh keeps the identity the app was first installed with, even from another computer. */
export const withCustomization = (
  source: AppSource,
  view: AppView
): AppSource => {
  const customize = customizationOf(view)

  return customize && source.kind !== 'installed'
    ? { ...source, customize }
    : source
}

/** What Refresh installs for an app: its kept copy, or its catalog app or source link. */
const refreshSource = (view: AppView): AppSource =>
  withCustomization(
    view.refresh?.kind === 'source'
      ? view.refresh.source
      : { kind: 'installed', bundleId: view.app.bundleId },
    view
  )

/** What a replacement file must preserve if a kept-copy refresh's IPA has to be changed. */
export const replacementFacts = (view: AppView) => ({
  replaces:
    view.app.record?.originalBundleId ??
    view.app.marker?.originalBundleId ??
    view.app.bundleId,
  customize: customizationOf(view)
})

/** Apps in their signing-team groups, in the order those teams first appear. */
const groupsByTeam = (views: readonly AppView[]): AppView[][] => {
  const groups = new Map<string, AppView[]>()
  for (const view of views) {
    const group = groups.get(view.app.teamId) ?? []
    group.push(view)
    groups.set(view.app.teamId, group)
  }

  return [...groups.values()]
}

/**
 * Refresh and Update start the same install run as Preload. Refresh asks the Engine first which apps only need a
 * new profile (their certificate still holds) and installs the others again from their kept IPA or source; Update
 * installs the newer version from its source. All keep the app's data (same bundle id, same team).
 */
export const useAppActions = () => {
  const { startApps } = useRun()
  const { engine, logger, backgroundMode, notifications } = useUiServices()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const device = useDeviceInUse()
  const account = useActiveAccount()
  // Asking Apple takes a few seconds: the rows say so, and Refresh can't be pressed again meanwhile.
  const plan = useMutation({
    mutationKey: REFRESH_PLAN_KEY,
    mutationFn: (query: Parameters<typeof engine.refreshPlan>[0]) =>
      engine.refreshPlan(query)
  })
  const isPlanning = useIsMutating({ mutationKey: REFRESH_PLAN_KEY }) > 0

  const attentionForAutomaticRefresh = async (
    reason: 'sign-in' | 'failure'
  ): Promise<boolean> => {
    const question = reason === 'sign-in'
    const focused = document.hasFocus()
    // Failure details live on Apps. A hidden or backgrounded window may be anywhere else, so put it there before
    // the notification or fallback reveal; a focused user is never navigated away from what they are doing.
    if (!question && !focused) void navigate({ to: '/apps' })

    return automaticAttention({
      focused,
      input: {
        kind: question
          ? 'automatic-refresh-question'
          : 'automatic-refresh-failed',
        title: question
          ? t('apps.auto.notifyQuestion.title')
          : t('apps.auto.notifyFailed.title'),
        body: question
          ? t('apps.auto.notifyQuestion.body')
          : t('apps.auto.notifyFailed.body')
      },
      notifications,
      backgroundMode,
      logger
    })
  }

  /** Whether a missing non-interactive plan answer may become a visible run. */
  const mayContinueWithoutPlan = async (
    signInNeeded: boolean,
    finalAttempt: boolean,
    automatic: boolean
  ): Promise<boolean> => {
    if (!automatic) return true
    if (!signInNeeded && !finalAttempt) return false
    // Sign-in comes after any downloads in the run, so do not wait for its question before making the run visible.
    logger.info(
      signInNeeded
        ? 'automatic refresh needs sign-in; showing Signet'
        : 'automatic refresh reached its final retry without an answer; showing Signet',
      { account: account?.id }
    )

    return attentionForAutomaticRefresh(signInNeeded ? 'sign-in' : 'failure')
  }

  /** Plans and starts one team's refresh; returns whether its run was given to the run store. */
  const refreshGroup = async (
    group: readonly AppView[],
    target: RefreshTarget,
    finalAttempt: boolean,
    options: RefreshOptions,
    queueBehind: boolean
  ): Promise<boolean> => {
    const first = group[0]
    if (!(device && account && first)) return false
    // Manual refresh may go on without Apple's answer (the run then shows what's wrong). So may an automatic
    // refresh when sign-in is needed, once the window is shown, when the failure is one waiting cannot fix, or
    // when this is its final bounded try. A passing failed check is postponed, since the run could otherwise
    // stall behind the tray first.
    let signInNeeded = false
    let failureWaitingCannotFix: unknown
    const decisions = await plan
      .mutateAsync({
        ...target,
        bundleIds: group.map((view) => view.app.bundleId)
      })
      .catch((error: unknown) => {
        if (needsInteractiveSignIn(error)) {
          signInNeeded = true
          return undefined
        }
        if (options.automatic === true && !canRetryAutomatically(error)) {
          failureWaitingCannotFix = error
          return undefined
        }
        if (options.automatic)
          logger.warn(
            finalAttempt
              ? "automatic refresh could not check Apple's certificate state on its final try"
              : "automatic refresh could not check Apple's certificate state; trying later",
            { error }
          )
        return undefined
      })
    if (decisions === undefined) {
      if (failureWaitingCannotFix !== undefined) {
        // Show the run that is about to fail rather than a notification with no recovery details. Recording the
        // spent retry below also keeps the run's own failure from asking for attention a second time.
        logger.warn(
          'automatic refresh cannot succeed by waiting; getting attention',
          {
            error: failureWaitingCannotFix
          }
        )
        if (!(await attentionForAutomaticRefresh('failure'))) return false
        options.onFailure?.(target, failureWaitingCannotFix)
      } else if (
        !(await mayContinueWithoutPlan(
          signInNeeded,
          finalAttempt,
          options.automatic === true
        ))
      )
        return false
    }

    const { reinstall, profiles } = refreshBatch(group, decisions)
    if (reinstall.length + profiles.length === 0) return false
    // The Engine numbers the apps installed again first, then the ones getting new profiles.
    // Keep the run input the same object the attempt callback saw: automatic refresh uses that identity to
    // attribute a later failure to exactly this try, not the previous one still on screen while Apple is asked.
    const input = Object.assign(target, {
      apps: reinstall.map(({ view }) => refreshSource(view))
    })

    return startApps(
      input,
      [
        ...reinstall.map(({ view, refresh: kind }) => ({
          name: view.app.name,
          version: view.app.version,
          source: refreshSource(view),
          iconUrl: view.iconUrl,
          tint: view.tint,
          ...replacementFacts(view),
          refresh: kind
        })),
        ...profiles.map((view) => ({
          name: view.app.name,
          version: view.app.version,
          source: { kind: 'installed', bundleId: view.app.bundleId } as const,
          iconUrl: view.iconUrl,
          tint: view.tint,
          ...replacementFacts(view),
          refresh: 'profile' as const
        }))
      ],
      {
        profiles: profiles.map((view) => view.app.bundleId),
        fromApps: true,
        ...(options.automatic ? { automatic: true } : {}),
        ...(queueBehind ? { queue: true as const } : {})
      }
    )
  }

  /** Refreshes the apps that can be refreshed here (an .ipa from another computer can't until it's added). */
  const refresh = async (
    views: readonly AppView[],
    options: RefreshOptions = {}
  ): Promise<boolean> => {
    const candidates = views.filter((view) => view.refresh)

    if (!(device && account && candidates[0]) || isPlanning) return false

    // One run signs with one team. Apps signed by different teams must keep those teams (and with them their
    // data), so each team gets its own planned run; the active-run store starts the later ones after completion.
    const prepared = groupsByTeam(candidates).flatMap((group) => {
      const first = group[0]
      if (!first) return []

      return [
        {
          group,
          target: {
            udid: device.udid,
            accountId: account.id,
            teamId: first.app.teamId
          },
          finalAttempt: group.some(
            (view) => options.isFinalAttempt?.(view) === true
          )
        }
      ]
    })
    // Every team's bounded try is reserved synchronously, before the first Apple answer can be awaited. Reserving
    // only the group currently being planned lets a render in that gap start the later teams again.
    for (const { group, target } of prepared) options.onAttempt?.(group, target)
    let started = false
    for (const { group, target, finalAttempt } of prepared)
      started =
        (await refreshGroup(group, target, finalAttempt, options, started)) ||
        started

    return started
  }

  const update = (views: readonly AppView[]) => {
    const updates = views.filter((view) => view.update)
    const sourceOf = (view: AppView): AppSource => {
      const update = view.update
      const source: AppSource = update?.catalog
        ? {
            kind: 'catalog',
            appId: update.catalog.appId,
            ...(update.catalog.channel
              ? { channel: update.catalog.channel }
              : {})
          }
        : {
            kind: 'url',
            url: update?.downloadUrl ?? '',
            replaces: update?.replaces ?? view.app.bundleId
          }

      return withCustomization(source, view)
    }

    if (!(device && account && updates[0])) return
    let started = false
    // Updates rewrite the app too: different signing teams get separate queued runs for the same reason as refresh.
    for (const group of groupsByTeam(updates)) {
      const first = group[0]
      if (!first) continue
      started =
        startApps(
          {
            udid: device.udid,
            accountId: account.id,
            teamId: first.app.teamId,
            apps: group.map(sourceOf)
          },
          group.map((view) => ({
            name: view.app.name,
            version: view.update?.version ?? view.app.version,
            source: sourceOf(view),
            iconUrl: view.iconUrl,
            tint: view.tint,
            ...replacementFacts(view)
          })),
          { fromApps: true, ...(started ? { queue: true as const } : {}) }
        ) || started
    }
  }

  return { refresh, update, isPlanning }
}
