// Plans each app's new identity under the team and checks the App ID budget for all of them at once, so a run
// that cannot fit fails before it creates a single App ID.
import { catalogReviewFactsFor } from '@installer/application/catalog-source.ts'
import {
  effectiveCustomizationOf,
  identityFor
} from '@installer/application/customization.ts'
import type { FlowRuntime } from '@installer/application/runtime.ts'
import {
  assertAppIdBudget,
  plannedIdentifiers
} from '@installer/domain/app-id-budget.ts'
import { StepLabel } from '@installer/domain/labels.ts'
import { StepWeight } from '@installer/domain/step-weights.ts'
import type { InstallState } from '@installer/domain/types.ts'
import type { Step } from '@installer/pipeline/types.ts'
import { required } from '@installer/steps/app-job.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

export const appIdsStep = (runtime: FlowRuntime): Step<InstallState> => ({
  id: 'app-ids',
  labelKey: StepLabel.appIds,
  weight: StepWeight.appleRequest,
  idempotent: true,
  run: async (state, context) => {
    const team = required(state.team, 'team')
    const apps = await Promise.all(
      state.apps.map(async (job) => {
        const review = await catalogReviewFactsFor(
          runtime.deps.catalog,
          job.source,
          context.signal
        )
        const { extensionsRequired, increasedMemoryLimit } = review

        return {
          ...job,
          extensionsRequired,
          identity: identityFor(
            required(job.inspection, 'inspection'),
            team.id,
            effectiveCustomizationOf(job.source, extensionsRequired),
            increasedMemoryLimit
          )
        }
      })
    )
    const owners = new Map<string, Set<number>>()
    apps.forEach((job, index) => {
      for (const bundle of job.identity.bundles) {
        const appsUsing = owners.get(bundle.identifier) ?? new Set<number>()
        appsUsing.add(index)
        owners.set(bundle.identifier, appsUsing)
      }
    })
    const duplicates = [...owners]
      .filter(([, appsUsing]) => appsUsing.size > 1)
      .map(([bundleId]) => bundleId)
    if (duplicates.length > 0)
      throw new SignetError(ErrorCode.DuplicateBundleIds, {
        data: { bundleIds: duplicates }
      })

    const developer = await runtime.developer(state.accountId)
    const plan = await developer.planAppIds(
      team,
      plannedIdentifiers(apps.map((job) => job.identity))
    )
    assertAppIdBudget(plan, state.tryAnyway)
    context.detail({
      kind: 'app-ids',
      created: plan.create.length,
      reused: plan.reuse.length,
      left: Math.max(0, plan.available - plan.create.length)
    })

    return { apps }
  }
})
