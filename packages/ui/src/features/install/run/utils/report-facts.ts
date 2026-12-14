import { modelName } from '@ui/features/devices/utils/model-name.ts'
import type { HostSystem } from '@ui/services/system/types.ts'
import type { ActiveRun } from '@ui/state/active-run/types.ts'

const computers = {
  linux: 'Linux',
  mac: 'macOS',
  windows: 'Windows'
} as const satisfies Record<HostSystem, string>

/** The operating-system family used in maintainer-facing report forms. */
export const systemReportName = (system: HostSystem): string =>
  computers[system]

/** The most exact host detail Signet can truthfully prefill, falling back to the OS family. */
export const computerReportName = (
  system: HostSystem,
  detail?: string
): string => detail ?? systemReportName(system)

/** The device model and iOS version maintainers need, with Apple's model identifier kept beside the name. */
export const deviceVersionText = (
  productType: string,
  iosVersion: string
): string => `${modelName(productType)} (${productType}), iOS ${iosVersion}`

/** The device facts a run reported while it still had the device, even if it was unplugged afterward. */
export const deviceReportOf = (run: ActiveRun) =>
  run.view.steps
    .map((step) => step.report)
    .find((report) => report?.kind === 'device')
