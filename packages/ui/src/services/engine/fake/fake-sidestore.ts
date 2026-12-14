// Repair SideStore for the fake Engine: the check reads the fake installed SideStore (its expiry) and the
// scenario's problems; a repair run plays the fixes it was asked for and clears those problems.
//   sidestore-broken      expired, holding no certificate, no pairing file, a remote pairing the device refuses
//   sidestore-unknown     installed by another tool (no mark), holding a replaced certificate, another computer's
//                         pairing files, an older version
//   sidestore-other-team  signed by another Apple ID, and expired
// Any other scenario: a SideStore with nothing wrong (none at all in `no-apps`).
import { compact } from '@signet/kernel'
import { StepLabel } from '@signet/rpc'
import {
  fakeInstallSteps,
  quick,
  reporting,
  step
} from '@ui/services/engine/fake/fake-install-steps.ts'
import type { FakeWorld } from '@ui/services/engine/fake/fake-world.ts'
import type {
  FakeInstalledApp,
  FakeInstallState,
  FakeRepairFixes,
  FakeSideStoreState,
  ScriptedStep
} from '@ui/services/engine/fake/types.ts'
import type { SideStoreCheck } from '@ui/services/engine/types.ts'

const LATEST = '0.7.0-alpha'
const CURRENT = '0.7.0-20260911.328+6032424a'
const DAY_MS = 24 * 60 * 60 * 1000

const initialState = (scenario: string): FakeSideStoreState => {
  if (scenario === 'sidestore-broken')
    return {
      expiredDays: 2,
      signing: 'valid',
      ownCertificate: 'missing',
      pairing: 'missing',
      remotePairing: 'rejected',
      version: CURRENT,
      signedBy: 'team'
    }
  if (scenario === 'sidestore-custom')
    return {
      signing: 'valid',
      ownCertificate: 'missing',
      pairing: 'missing',
      remotePairing: 'rejected',
      version: CURRENT,
      signedBy: 'team'
    }
  if (scenario === 'sidestore-unknown')
    return {
      signing: 'unknown',
      ownCertificate: 'other',
      pairing: 'other-computer',
      remotePairing: 'other-computer',
      version: '0.6.2',
      signedBy: 'team'
    }
  if (scenario === 'sidestore-other-team')
    return {
      expiredDays: 1,
      signing: 'unknown',
      ownCertificate: 'valid',
      pairing: 'this-computer',
      remotePairing: 'accepted',
      version: CURRENT,
      signedBy: 'other-apple-id'
    }

  return {
    signing: 'valid',
    ownCertificate: 'valid',
    pairing: 'this-computer',
    remotePairing: 'accepted',
    version: CURRENT,
    signedBy: 'team'
  }
}

/** The fixes a repair run plays, with the Engine's step ids. */
const repairSteps = (
  world: FakeWorld,
  input: FakeRepairFixes
): ScriptedStep<FakeInstallState>[] => {
  if (input.reinstall) return fakeInstallSteps(world)

  return [
    step(world, 'device', StepLabel.device, 1, quick),
    ...(input.profile
      ? [
          step(world, 'sign-in', StepLabel.signIn, 1, quick),
          step(world, 'team', StepLabel.team, 1, quick),
          step(world, 'register-device', StepLabel.registerDevice, 1, quick),
          step(
            world,
            'profiles-0',
            StepLabel.refreshProfiles,
            2,
            reporting({ kind: 'profiles', count: 1 })
          )
        ]
      : []),
    ...(input.pairing
      ? [
          step(
            world,
            'pairing',
            StepLabel.pairing,
            1,
            reporting({ kind: 'pairing', apps: ['SideStore'], remote: true })
          )
        ]
      : [])
  ]
}

export const createFakeSideStore = (
  world: FakeWorld,
  installed: () => Promise<readonly FakeInstalledApp[]>
) => {
  let state = initialState(world.scenario)

  return {
    check: async (): Promise<SideStoreCheck> => {
      await world.appleAnswer()
      const app = (await installed()).find(
        (candidate) =>
          candidate.bundleId.startsWith('com.SideStore.SideStore.') ||
          candidate.marker?.originalBundleId === 'com.SideStore.SideStore' ||
          candidate.record?.originalBundleId === 'com.SideStore.SideStore'
      )

      if (!app) return { locked: false, developerMode: 'on' }

      return {
        locked: false,
        developerMode: 'on',
        sideStore: compact({
          bundleId:
            state.signedBy === 'team'
              ? app.bundleId
              : 'com.SideStore.SideStore.OTHERTEAM',
          version: state.version,
          latest: LATEST,
          channel: 'stable' as const,
          signedBy: state.signedBy,
          expiresAt:
            state.expiredDays === undefined
              ? app.expiresAt
              : new Date(Date.now() - state.expiredDays * DAY_MS),
          customize: app.marker?.customize ?? app.record?.customize,
          signing: state.signing,
          ownCertificate: state.ownCertificate,
          pairing: state.pairing,
          remotePairing: state.remotePairing
        })
      }
    },
    steps: repairSteps,
    /** After a repair run: its fixes take hold. */
    repaired: (input: FakeRepairFixes) => {
      const reinstalled = input.reinstall
        ? {
            signing: 'valid' as const,
            ownCertificate: 'valid' as const,
            pairing: 'this-computer' as const,
            remotePairing: 'accepted' as const,
            version: CURRENT
          }
        : {}

      const { expiredDays, ...rest } = state
      const renewed = input.reinstall || input.profile

      state = {
        ...rest,
        ...reinstalled,
        ...(input.pairing
          ? {
              pairing: 'this-computer' as const,
              remotePairing: 'accepted' as const
            }
          : {}),
        ...(renewed || expiredDays === undefined ? {} : { expiredDays })
      }
    }
  }
}
