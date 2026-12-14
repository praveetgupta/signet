import { describe, expect, it } from 'vitest'

import type { RunTarget } from '@ui/features/install/run/types.ts'
import { validationReportUrl } from '@ui/features/install/run/utils/validation-report-url.ts'
import type { HostSystem } from '@ui/services/system/types.ts'
import type { ActiveRun, RunApp, StepView } from '@ui/state/active-run/types.ts'

const SECRET_ACCOUNT = 'secret-account@example.com'
const SECRET_UDID = '00008030-SECRET-DEVICE'

const deviceStep = (connection: 'usb' | 'network'): StepView => ({
  id: 'device',
  labelKey: 'install.steps.device',
  state: 'done',
  fraction: 1,
  report: {
    kind: 'device',
    productType: 'iPhone17,1',
    iosVersion: '26.1',
    connection
  }
})

const view = (connection?: 'usb' | 'network') => ({
  status: 'completed' as const,
  steps: connection ? [deviceStep(connection)] : [],
  fraction: 1
})

const sidestoreRun = (
  variant: 'sidestore' | 'livecontainer',
  connection: 'usb' | 'network' = 'usb',
  repair = false
): ActiveRun => ({
  kind: 'sidestore',
  input: {
    udid: SECRET_UDID,
    accountId: SECRET_ACCOUNT,
    variant
  },
  ...(repair
    ? {
        repair: {
          bundleId: 'com.SideStore.SideStore',
          reinstall: true,
          profile: false,
          pairing: false
        }
      }
    : {}),
  view: view(connection),
  startedAt: '2026-12-14T00:00:00.000Z'
})

const appsRun = (
  apps: readonly RunApp[],
  connection: 'usb' | 'network' = 'usb'
): ActiveRun => ({
  kind: 'apps',
  input: {
    udid: SECRET_UDID,
    accountId: SECRET_ACCOUNT,
    apps: apps.map((app) => app.source)
  },
  apps,
  view: view(connection),
  startedAt: '2026-12-14T00:00:00.000Z'
})

const target = (kind: RunTarget['kind']): RunTarget => ({
  kind,
  app: 'App',
  count: 1,
  channel: undefined,
  deviceName: 'iPhone',
  appleId: SECRET_ACCOUNT
})

const report = (
  run: ActiveRun,
  system: HostSystem = 'linux',
  systemDetail?: string
) => {
  const url = validationReportUrl({
    run,
    target: target(run.kind),
    appVersion: '0.0.0-test',
    system,
    systemDetail
  })
  expect(decodeURIComponent(url)).not.toContain(SECRET_ACCOUNT)
  expect(decodeURIComponent(url)).not.toContain(SECRET_UDID)

  return new URL(url)
}

describe('validationReportUrl', () => {
  it('uses the LiveContainer flow and Wi-Fi exactly as the form words them', () => {
    const url = report(sidestoreRun('livecontainer', 'network'), 'mac')

    expect(url.searchParams.get('computer')).toBe('macOS')
    expect(url.searchParams.get('device')).toBe(
      'iPhone 16 Pro (iPhone17,1), iOS 26.1'
    )
    expect(url.searchParams.get('connection')).toBe('Wi-Fi')
    expect(url.searchParams.get('flow')).toBe(
      'LiveContainer + SideStore installation'
    )
  })

  it('classifies catalog, local/link and refresh runs conservatively', () => {
    const catalog = appsRun([
      { name: 'Delta', source: { kind: 'catalog', appId: 'delta' } }
    ])
    const local = appsRun([
      {
        name: 'Game',
        source: { kind: 'file', fileId: 'opaque-private-file-id' }
      }
    ])
    const refresh = appsRun([
      {
        name: 'Delta',
        source: { kind: 'installed', bundleId: 'com.rileytestut.Delta' },
        refresh: 'profile'
      }
    ])

    expect(report(catalog).searchParams.get('flow')).toBe(
      'Catalog app installation'
    )
    expect(report(local).searchParams.get('flow')).toBe(
      'Local or direct-link IPA installation'
    )
    expect(report(local).search).not.toContain('opaque-private-file-id')
    expect(report(refresh).searchParams.get('flow')).toBe(
      'Refreshing installed apps'
    )

    const mixedSave = appsRun([
      { name: 'Delta', source: { kind: 'catalog', appId: 'delta' } },
      {
        name: 'Game',
        source: { kind: 'file', fileId: 'opaque-private-file-id' },
        save: true
      }
    ])
    expect(report(mixedSave).searchParams.get('flow')).toBe(
      'Catalog app installation'
    )
  })

  it('does not call a repair a first SideStore installation', () => {
    const url = report(sidestoreRun('sidestore', 'usb', true), 'windows')

    expect(url.searchParams.get('computer')).toBe('Windows')
    expect(url.searchParams.get('flow')).toBe('Something else')
  })

  it('uses the exact host OS detail the desktop exposes instead of only its family', () => {
    const url = report(
      sidestoreRun('sidestore'),
      'windows',
      'Windows 10.0.26200'
    )

    expect(url.searchParams.get('computer')).toBe('Windows 10.0.26200')
  })
})
