import { useMutationState } from '@tanstack/react-query'

import { REFRESH_PLAN_KEY } from '@ui/features/apps/constants.ts'
import type { AppRunState } from '@ui/features/apps/types.ts'
import { groupSteps } from '@ui/features/install/run/utils/group-steps.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import { isRunActive } from '@ui/state/active-run/run-view.ts'
import type { ActiveRun, StepView } from '@ui/state/active-run/types.ts'

/** An app's place in the run: done, waiting for its turn, or which of its steps runs and how far it is. */
const stateOf = (steps: readonly StepView[]): AppRunState => {
  const done = steps.filter(
    (step) => step.state === 'done' || step.state === 'skipped'
  ).length
  const current = steps.find(
    (step) => step.state === 'active' || step.state === 'waiting'
  )

  if (steps.length > 0 && done === steps.length) return { kind: 'done' }
  if (!current) return { kind: 'waiting' }

  return {
    kind: 'running',
    labelKey: current.labelKey as TranslationKey,
    fraction: (done + current.fraction) / steps.length
  }
}

/** The key an update's run state is under: its download link (the run doesn't know the app's bundle id yet). */
export const runKeyOfUrl = (url: string) => `url:${url}`

/** The key a catalog app's run state is under (an app installed again from the catalog). */
export const runKeyOfCatalog = (appId: string) => `catalog:${appId}`

/** Progress keyed by app for the active apps run, empty for any other state. */
const activeRunStates = (
  run: ActiveRun | undefined
): Map<string, AppRunState> => {
  const states = new Map<string, AppRunState>()
  if (run?.kind !== 'apps' || !isRunActive(run.view)) return states

  for (const group of groupSteps(run.view.steps, run.apps)) {
    const source = group.app?.source
    const state = stateOf(group.steps)

    if (source?.kind === 'installed') states.set(source.bundleId, state)
    if (source?.kind === 'url') states.set(runKeyOfUrl(source.url), state)
    if (source?.kind === 'catalog')
      states.set(runKeyOfCatalog(source.appId), state)
  }

  return states
}

/**
 * For each app the run (started from the Apps page or by automatic refresh) refreshes, by bundle id, or updates,
 * by its download link; before a refresh starts, the apps Apple is being asked about.
 */
export const useAppRunStates = (): ReadonlyMap<string, AppRunState> => {
  const { run } = useRun()
  const checking = useMutationState({
    filters: { mutationKey: REFRESH_PLAN_KEY, status: 'pending' },
    select: (mutation) =>
      (mutation.state.variables as { bundleIds?: readonly string[] })
        ?.bundleIds ?? []
  }).flat()
  const states = activeRunStates(run)
  // Mixed-team batches plan their next team while the previous team's run is active: show both truths at once.
  for (const bundleId of checking)
    if (!states.has(bundleId)) states.set(bundleId, { kind: 'checking' })

  return states
}
