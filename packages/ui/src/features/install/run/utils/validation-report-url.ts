import type { RunTarget } from '@ui/features/install/run/types.ts'
import {
  computerReportName,
  deviceReportOf,
  deviceVersionText
} from '@ui/features/install/run/utils/report-facts.ts'
import type { HostSystem } from '@ui/services/system/types.ts'
import type { ActiveRun } from '@ui/state/active-run/types.ts'

const ISSUE_URL =
  'https://github.com/praveetgupta/signet/issues/new?template=device-validation.yml'

const flowOf = (run: ActiveRun): string => {
  if (run.kind === 'sidestore') {
    if (run.repair) return 'Something else'
    return run.input.variant === 'livecontainer'
      ? 'LiveContainer + SideStore installation'
      : 'SideStore installation'
  }
  const installed = run.apps.filter((app) => app.save !== true)
  if (installed.length === 0) return 'Something else'
  if (installed.every((app) => app.refresh !== undefined))
    return 'Refreshing installed apps'
  if (installed.every((app) => app.source.kind === 'catalog'))
    return 'Catalog app installation'
  if (
    installed.some(
      (app) => app.source.kind === 'file' || app.source.kind === 'url'
    )
  )
    return 'Local or direct-link IPA installation'

  return 'Something else'
}

/**
 * The validation form with facts Signet already knows filled in. The seed is deliberately minimal and free of
 * Apple IDs, account ids, UDIDs, paths, serial numbers and app-file names; the user can edit everything before
 * posting it.
 */
export const validationReportUrl = ({
  run,
  target,
  appVersion,
  system,
  systemDetail
}: {
  readonly run: ActiveRun
  readonly target: RunTarget
  readonly appVersion: string
  readonly system: HostSystem
  readonly systemDetail?: string | undefined
}): string => {
  const parameters = new URLSearchParams()
  const info = target.check?.info
  const deviceReport = deviceReportOf(run)
  parameters.set('version', appVersion)
  parameters.set('computer', computerReportName(system, systemDetail))
  if (deviceReport?.kind === 'device') {
    parameters.set(
      'device',
      deviceVersionText(deviceReport.productType, deviceReport.iosVersion)
    )
    parameters.set(
      'connection',
      deviceReport.connection === 'network' ? 'Wi-Fi' : 'USB'
    )
  } else if (info)
    parameters.set(
      'device',
      deviceVersionText(info.productType, info.productVersion)
    )
  parameters.set('flow', flowOf(run))
  parameters.set('result', 'Worked')
  parameters.set('details', 'The flow completed successfully.')

  return `${ISSUE_URL}&${parameters.toString()}`
}
