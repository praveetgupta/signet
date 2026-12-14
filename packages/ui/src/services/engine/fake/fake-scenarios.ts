// What the fake Engine plays. Each scenario changes one thing about the happy path; a failing one fails its step
// once with a real ErrorCode, so retrying from the checkpoint succeeds.
import { ErrorCode } from '@signet/kernel'
import type {
  FakeFailure,
  FakeScenarioId
} from '@ui/services/engine/fake/types.ts'

export const fakeScenarioIds = [
  'happy',
  'computer-not-ready',
  'hot-plug',
  'local-network-denied',
  'devices',
  'accounts',
  'code-needed',
  'no-accounts',
  'sign-in-no-2fa',
  'no-keychain',
  'wifi',
  'apps-due',
  'apps-expired',
  'apps-expired-device-locked',
  'apps-expired-offline',
  'apps-expired-plan-offline',
  'apps-expired-session-expired',
  'apps-expired-certificate-limit',
  'apps-expired-two-teams',
  'apps-updates-two-teams',
  'apps-profile-gone',
  'no-apps',
  'source-offline',
  'sources-added',
  'checklist-todo',
  'sidestore-broken',
  'sidestore-custom',
  'sidestore-unknown',
  'sidestore-other-team',
  'wrong-password',
  'two-factor',
  'two-teams',
  'certificate-limit',
  'free-app-limit',
  'retry',
  'device-locked',
  'device-support',
  'app-id-quota',
  'team-limit',
  'profile-banned',
  'offline',
  'checksum',
  'source-gone',
  'bad-ipa',
  'wrong-app',
  'duplicate-ids',
  'unsupported-ios',
  'anisette',
  'logs',
  'paired-tv',
  'tv-updated',
  'pairing-backoff',
  'pairing-screen-closed',
  'plan-download',
  'sidestore-unsupported',
  'remote-pairing-fails'
] as const

/** The step each failing scenario stops at, once. */
export const fakeFailures: Partial<Record<FakeScenarioId, FakeFailure>> = {
  'device-locked': { stepId: 'install-0', code: ErrorCode.DeviceLocked },
  'apps-expired-device-locked': {
    stepId: 'install-0',
    code: ErrorCode.DeviceLocked
  },
  'apps-expired-offline': {
    stepId: 'install-0',
    code: ErrorCode.Offline
  },
  'device-support': { stepId: 'device', code: ErrorCode.UsbmuxdUnavailable },
  'app-id-quota': { stepId: 'app-ids', code: ErrorCode.AppIdQuotaExceeded },
  'team-limit': { stepId: 'app-ids', code: ErrorCode.DeviceLimit },
  'profile-banned': { stepId: 'install-0', code: ErrorCode.ProfileBanned },
  offline: { stepId: 'resolve-0', code: ErrorCode.Offline },
  checksum: { stepId: 'download-0', code: ErrorCode.ChecksumMismatch },
  'source-gone': { stepId: 'resolve-0', code: ErrorCode.ReleaseSourceGone },
  'bad-ipa': { stepId: 'inspect-0', code: ErrorCode.InvalidBundle },
  'wrong-app': { stepId: 'inspect-0', code: ErrorCode.WrongApp },
  'duplicate-ids': { stepId: 'app-ids', code: ErrorCode.DuplicateBundleIds },
  'unsupported-ios': { stepId: 'inspect-0', code: ErrorCode.UnsupportedIos },
  anisette: { stepId: 'sign-in', code: ErrorCode.AnisetteUnavailable },
  'remote-pairing-fails': {
    stepId: 'pairing-0',
    code: ErrorCode.RemotePairingUnavailable
  }
}

export const isFakeScenarioId = (value: unknown): value is FakeScenarioId =>
  typeof value === 'string' &&
  (fakeScenarioIds as readonly string[]).includes(value)

/** `?scenario=two-factor` picks a scenario in the dev host; anything else plays the happy path. */
export const scenarioFromSearch = (search: string): FakeScenarioId => {
  const value = new URLSearchParams(search).get('scenario')

  return isFakeScenarioId(value) ? value : 'happy'
}

/** The website demo exposes only polished paths, although development can reach every test scenario. */
export const demoScenarioFromSearch = (search: string): FakeScenarioId => {
  const scenario = scenarioFromSearch(search)

  return scenario === 'two-factor' || scenario === 'retry' ? scenario : 'happy'
}
