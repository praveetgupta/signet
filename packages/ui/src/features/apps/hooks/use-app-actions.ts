import { useIsMutating, useMutation } from '@tanstack/react-query'

import { ErrorCode, SignetError } from '@signet/kernel'
import { REFRESH_PLAN_KEY } from '@ui/features/apps/constants.ts'
import type { AppView } from '@ui/features/apps/types.ts'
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

/**
 * Refresh and Update start the same install run as Preload. Refresh asks the Engine first which apps only need a
 * new profile (their certificate still holds) and installs the others again from their kept IPA or source; Update
 * installs the newer version from its source. All keep the app's data (same bundle id, same team).
 */
export const useAppActions = () => {
  const { startApps } = useRun()
  const { engine, logger, backgroundMode } = useUiServices()
  const device = useDeviceInUse()
  const account = useActiveAccount()
  // Asking Apple takes a few seconds: the rows say so, and Refresh can't be pressed again meanwhile.
  const plan = useMutation({
    mutationKey: REFRESH_PLAN_KEY,
    mutationFn: (query: Parameters<typeof engine.refreshPlan>[0]) =>
      engine.refreshPlan(query)
  })
  const isPlanning = useIsMutating({ mutationKey: REFRESH_PLAN_KEY }) > 0

  const revealForAutomaticRefresh = async (
    reason: 'sign-in' | 'failure'
  ): Promise<boolean> => {
    if (backgroundMode?.reveal === undefined) return true
    try {
      await backgroundMode.reveal()
      return true
    } catch (error) {
      logger.warn('automatic refresh could not show the window; trying later', {
        error,
        reason
      })
      return false
    }
  }

  /** Refreshes the apps that can be refreshed here (an .ipa from another computer can't until it's added). */
  const refresh = async (
    views: readonly AppView[],
    options: {
      readonly onAttempt?: () => void
      /** Automatic refresh: Apple's non-interactive check must answer, and any later question reveals the window. */
      readonly automatic?: boolean
      /** This is the last bounded try: a failure must be shown rather than left unseen. */
      readonly finalAttempt?: boolean
    } = {}
  ): Promise<boolean> => {
    const candidates = views.filter((view) => view.refresh)
    const first = candidates[0]

    if (!(device && account && first) || isPlanning) return false
    // Synchronous, before the first await: automatic refresh can reserve its bounded attempt without a second
    // render slipping in and asking Apple twice.
    options.onAttempt?.()

    const target = {
      udid: device.udid,
      accountId: account.id,
      teamId: first.app.teamId
    }
    // Manual refresh may go on without Apple's answer (the run then shows what's wrong). So may an automatic
    // refresh when sign-in is needed, once the window is shown, or when this is its final bounded try. Any other
    // failed non-interactive check is postponed, since the run could otherwise stall behind the tray first.
    let signInNeeded = false
    const decisions = await plan
      .mutateAsync({
        ...target,
        bundleIds: candidates.map((view) => view.app.bundleId)
      })
      .catch((error: unknown) => {
        if (needsInteractiveSignIn(error)) {
          signInNeeded = true
          return undefined
        }
        if (options.automatic)
          logger.warn(
            options.finalAttempt === true
              ? "automatic refresh could not check Apple's certificate state on its final try"
              : "automatic refresh could not check Apple's certificate state; trying later",
            { error }
          )
        return undefined
      })
    if (decisions === undefined && options.automatic) {
      if (!signInNeeded && options.finalAttempt !== true) return false
      // Sign-in comes after any downloads in the run, so do not wait for its question before making the run visible.
      logger.info(
        signInNeeded
          ? 'automatic refresh needs sign-in; showing Signet'
          : 'automatic refresh reached its final retry without an answer; showing Signet',
        { account: account.id }
      )
      if (
        !(await revealForAutomaticRefresh(signInNeeded ? 'sign-in' : 'failure'))
      )
        return false
    }
    const { reinstall, profiles } = refreshBatch(candidates, decisions)

    if (reinstall.length + profiles.length === 0) return false
    // The Engine numbers the apps installed again first, then the ones getting new profiles.
    startApps(
      { ...target, apps: reinstall.map(({ view }) => refreshSource(view)) },
      [
        ...reinstall.map(({ view, refresh: kind }) => ({
          name: view.app.name,
          version: view.app.version,
          source: refreshSource(view),
          ...replacementFacts(view),
          refresh: kind
        })),
        ...profiles.map((view) => ({
          name: view.app.name,
          version: view.app.version,
          source: { kind: 'installed', bundleId: view.app.bundleId } as const,
          ...replacementFacts(view),
          refresh: 'profile' as const
        }))
      ],
      {
        profiles: profiles.map((view) => view.app.bundleId),
        fromApps: true,
        ...(options.automatic ? { automatic: true } : {})
      }
    )
    return true
  }

  const update = (views: readonly AppView[]) => {
    const updates = views.filter((view) => view.update)
    const first = updates[0]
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

    if (!(device && account && first)) return
    startApps(
      {
        udid: device.udid,
        accountId: account.id,
        teamId: first.app.teamId,
        apps: updates.map(sourceOf)
      },
      updates.map((view) => ({
        name: view.app.name,
        version: view.update?.version ?? view.app.version,
        source: sourceOf(view),
        ...replacementFacts(view)
      })),
      { fromApps: true }
    )
  }

  return { refresh, update, isPlanning }
}
