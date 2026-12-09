import { describe, expect, it } from 'vitest'

import { refreshPlan } from '@ui/features/apps/utils/refresh-plan.ts'
import type { InstalledApp } from '@ui/services/engine/types.ts'

const SIDESTORE = 'com.SideStore.SideStore.TEAM'
const origin = {
  kind: 'catalog',
  appId: 'sidestore',
  channel: 'stable'
} as const

/** SideStore as Signet installed it, at `installed`, with this computer's copy of `kept` (none: from elsewhere). */
const sideStore = (installed: string, kept?: string): InstalledApp => ({
  bundleId: SIDESTORE,
  name: 'SideStore',
  version: installed,
  teamId: 'TEAM',
  marker: {
    originalBundleId: 'com.SideStore.SideStore',
    origin,
    certificateSerial: 'AAAA01'
  },
  ...(kept
    ? {
        record: {
          udid: 'UDID',
          bundleId: SIDESTORE,
          originalBundleId: 'com.SideStore.SideStore',
          name: 'SideStore',
          version: kept,
          origin,
          installedAt: '2026-10-13T10:00:00Z',
          keptKey: 'kept'
        }
      }
    : {})
})

const plan = (app: InstalledApp) =>
  refreshPlan(app, 'Signet catalog', [], [], 'Signet catalog')

describe('refreshPlan', () => {
  it("uses this computer's copy when it is the version on the device", () => {
    expect(plan(sideStore('0.6.2', '0.6.2'))).toEqual({ kind: 'kept' })
  })

  it('downloads the version on the device when the copy is another one (the app updated itself) or there is none', () => {
    for (const app of [sideStore('0.6.3', '0.6.2'), sideStore('0.6.3')])
      expect(plan(app)).toEqual({
        kind: 'source',
        source: { ...origin, version: '0.6.3' },
        from: 'Signet catalog'
      })
  })

  it('uses the release version recorded in the mark to fetch a differently-numbered bundle version', () => {
    const ppssppOrigin = {
      kind: 'catalog',
      appId: 'ppsspp',
      channel: 'stable',
      releaseVersion: 'v2.0'
    } as const
    const app: InstalledApp = {
      bundleId: 'org.ppsspp.ppsspp.TEAM',
      name: 'PPSSPP',
      version: '20000.0.0',
      teamId: 'TEAM',
      marker: {
        originalBundleId: 'org.ppsspp.ppsspp',
        origin: ppssppOrigin,
        certificateSerial: 'AAAA01'
      }
    }

    expect(plan(app)).toEqual({
      kind: 'source',
      source: { ...ppssppOrigin, version: '20000.0.0' },
      from: 'Signet catalog'
    })
  })
})
