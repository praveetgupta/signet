import { useAccountView } from '@ui/features/accounts/hooks/use-account-view.ts'
import { useDeviceView } from '@ui/features/devices/hooks/use-device-view.ts'
import type { PlanTarget } from '@ui/features/preload/home/hooks/use-preload-rows.ts'
import { useAccounts } from '@ui/hooks/queries/use-accounts.ts'
import { useDevices } from '@ui/hooks/queries/use-devices.ts'
import {
  useActiveAccount,
  useDeviceInUse,
  useDevicesInUse
} from '@ui/hooks/use-selection.ts'

/**
 * The device and Apple ID in use, their states, and the target the apps are planned for once both are ready (as
 * on the Install page: an Apple ID still being checked is fine). Unlike SideStore, preloaded apps also go to an
 * Apple TV or Vision Pro.
 */
export const usePlanTarget = () => {
  const devices = useDevices()
  const accounts = useAccounts()
  const inUse = useDeviceInUse()
  const account = useActiveAccount()
  const deviceView = useDeviceView(inUse?.udid, inUse?.device)
  const deviceState = devices.isPending ? 'checking' : deviceView.state
  const accountView = useAccountView(account, useDevicesInUse())
  const accountState = accounts.isPending ? 'checking' : accountView.state
  const canPlan =
    inUse !== undefined &&
    account !== undefined &&
    deviceState === 'ready' &&
    (accountView.state === 'ready' || accountView.state === 'checking')
  const target: PlanTarget | undefined = canPlan
    ? { udid: inUse.udid, accountId: account.id }
    : undefined
  const info = deviceView.check?.info
  // Catalog minimum-iOS metadata is meaningful only for a device that itself runs iOS/iPadOS; tvOS and
  // visionOS compatibility is more specific and is left to the Engine's plan.
  const iosDevice =
    info?.deviceClass === 'iPhone' || info?.deviceClass === 'iPad'

  return {
    target,
    deviceState,
    accountState,
    iosVersion: iosDevice ? info?.productVersion : undefined
  }
}
