import { DeviceNotice } from '@ui/features/devices/components/device-notice.tsx'
import { NoDeviceNotice } from '@ui/features/devices/components/no-device-notice.tsx'
import { useDeviceView } from '@ui/features/devices/hooks/use-device-view.ts'
import { useDevices } from '@ui/hooks/queries/use-devices.ts'
import { useDeviceInUse } from '@ui/hooks/use-selection.ts'

/** What to fix on the device in use before installing; nothing when it is ready. */
export const DeviceInUseNotice = () => {
  const devices = useDevices()
  const inUse = useDeviceInUse()
  const view = useDeviceView(inUse?.udid, inUse?.device)
  if (devices.isPending) return null
  if (!inUse) return <NoDeviceNotice />

  return <DeviceNotice udid={inUse.udid} view={view} />
}
