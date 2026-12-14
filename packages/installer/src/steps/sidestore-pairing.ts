// Repair SideStore: this computer's pairing file in the installed SideStore's Documents, replacing what's there.
import type { FlowRuntime } from '@installer/application/runtime.ts'
import { StepLabel } from '@installer/domain/labels.ts'
import { StepWeight } from '@installer/domain/step-weights.ts'
import type { InstallState } from '@installer/domain/types.ts'
import type { Step } from '@installer/pipeline/types.ts'
import { resetDeviceAfterConnectionFailure } from '@installer/steps/device-reset.ts'
import { PAIRING_APPS } from '@signet/device'

const SIDESTORE_APP_ID = 'sidestore'

export const sideStorePairingStep = (
  runtime: FlowRuntime,
  bundleId: string
): Step<InstallState> => ({
  id: 'pairing',
  labelKey: StepLabel.pairing,
  weight: StepWeight.pairing,
  idempotent: true,
  run: async (state, context) => {
    const files =
      PAIRING_APPS.find((app) => app.id === SIDESTORE_APP_ID)?.files ?? []
    const handle = await runtime.device(state.udid)
    const { classic, remote, merged, remoteHow } = await handle
      .placePairingFile(
        files.map((path) => ({ bundleId, path })),
        {
          signal: context.signal
        }
      )
      .catch(async (error: unknown) => {
        await resetDeviceAfterConnectionFailure(runtime, error)
        throw error
      })
    context.detail(
      remoteHow !== undefined
        ? { kind: 'pairing', apps: ['SideStore'], remote: true }
        : { kind: 'pairing', apps: ['SideStore'] }
    )

    return { pairingPlaced: [...classic, ...remote, ...merged] }
  }
})
