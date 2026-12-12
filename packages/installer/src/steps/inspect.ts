// Reads the IPA before any Apple call, so a broken or encrypted app, one the device cannot run (iOS too old,
// wrong device family, no 64-bit slice), a catalog download for another app, or another app than the one a Refresh
// or Update replaces, fails without using up App IDs. A Refresh that has to install an app again keeps its version:
// any other version is refused. The device step runs first.
import type { FlowRuntime } from '@installer/application/runtime.ts'
import { StepLabel } from '@installer/domain/labels.ts'
import { StepWeight } from '@installer/domain/step-weights.ts'
import type { InstallState } from '@installer/domain/types.ts'
import type { Step } from '@installer/pipeline/types.ts'
import {
  appStepId,
  jobAt,
  required,
  updateJob
} from '@installer/steps/app-job.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'
import { assertCompatible } from '@signet/signer'

export const inspectStep = (
  runtime: FlowRuntime,
  index: number
): Step<InstallState> => ({
  id: appStepId('inspect', index),
  labelKey: StepLabel.inspect,
  weight: StepWeight.inspect,
  idempotent: true,
  run: async (state, context) => {
    const job = jobAt(state, index)
    const file = required(job.file, 'IPA file')
    const inspection = await runtime.deps.signer.inspect(file, context.signal)
    let expected: string | undefined
    if (job.source.kind === 'catalog') {
      expected = (
        await runtime.deps.catalog.app(job.source.appId, context.signal)
      ).bundleId
    } else if (job.source.kind === 'file' || job.source.kind === 'url') {
      expected = job.source.replaces
    }

    const version =
      job.source.kind === 'catalog' ||
      job.source.kind === 'file' ||
      job.source.kind === 'url'
        ? job.source.version
        : undefined

    if (expected !== undefined && inspection.app.identifier !== expected)
      throw new SignetError(ErrorCode.WrongApp, {
        data: { expected, found: inspection.app.identifier }
      })
    if (version !== undefined && inspection.app.version !== version)
      throw new SignetError(ErrorCode.VersionUnavailable, {
        data: { expected: version, found: inspection.app.version ?? null }
      })
    assertCompatible(inspection, required(state.device, 'device summary'))
    context.detail(
      compact({
        kind: 'app' as const,
        name: inspection.app.name,
        version: inspection.app.version,
        extensions: inspection.nested.filter(
          (bundle) => bundle.kind === 'appex'
        ).length
      })
    )

    return updateJob(state, index, { inspection })
  }
})
