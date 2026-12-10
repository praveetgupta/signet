// Whether an install can start, and if not, the one thing to do first: the device (SideStore isn't for an Apple TV or
// Vision Pro), then the Apple ID, then a plan still being read, one the device can't run, and the App IDs left this
// week. An Apple ID that needs signing in again is fine: the run asks for the password.
import type { AccountState } from '@ui/features/accounts/types.ts'
import type {
  InstallDeviceState,
  PlanReadiness
} from '@ui/features/install/home/types.ts'
import { errorTitleKey } from '@ui/i18n/required-keys.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'

export type Readiness = {
  readonly isReady: boolean
  readonly reasonKey: TranslationKey
}

const notReady = (reasonKey: TranslationKey): Readiness => ({
  isReady: false,
  reasonKey
})

export const installReadiness = (
  device: InstallDeviceState | undefined,
  account: AccountState | undefined,
  plan: PlanReadiness = {}
): Readiness => {
  if (!device) return notReady('install.readiness.noDevice')
  if (device === 'noSideStore') return notReady('install.readiness.noSideStore')
  if (device === 'checking') return notReady('install.readiness.checking')
  if (device !== 'ready') return notReady('install.readiness.device')
  if (!account) return notReady('install.readiness.noAccount')
  if (account === 'checking') return notReady('install.readiness.checking')
  if (account === 'blocked') return notReady('install.readiness.blocked')
  if (plan.isPending) return notReady('downloadProgress.checking')
  if (plan.compatibility)
    return notReady(errorTitleKey(plan.compatibility.code))
  if (plan.hasEnoughAppIds === false)
    return notReady('install.readiness.appIds')
  return { isReady: true, reasonKey: 'install.readiness.ready' }
}
