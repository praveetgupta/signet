import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ErrorCode, SignetError } from '@signet/kernel'
import { renderAppHook } from '@ui/__tests__/hook-wrapper.tsx'
import { usePreloadRows } from '@ui/features/preload/home/hooks/use-preload-rows.ts'
import {
  planDownload,
  planDownloadKey
} from '@ui/hooks/queries/plan-downloads.ts'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'
import { useAccounts } from '@ui/hooks/queries/use-accounts.ts'
import { useAppIcon } from '@ui/hooks/queries/use-app-icon.ts'
import { useAppIdQuota } from '@ui/hooks/queries/use-app-id-quota.ts'
import { useCatalogApps } from '@ui/hooks/queries/use-catalog-apps.ts'
import { useCatalogReleases } from '@ui/hooks/queries/use-catalog-releases.ts'
import { useCertificates } from '@ui/hooks/queries/use-certificates.ts'
import { useDeviceStatus } from '@ui/hooks/queries/use-device-status.ts'
import { uniqueDevices, useDevices } from '@ui/hooks/queries/use-devices.ts'
import { usePlanInstall } from '@ui/hooks/queries/use-plan-install.ts'
import { useRecommendedChannel } from '@ui/hooks/queries/use-recommended-channel.ts'
import { useSourceApps } from '@ui/hooks/queries/use-source-apps.ts'
import { useSources } from '@ui/hooks/queries/use-sources.ts'
import { useTeams } from '@ui/hooks/queries/use-teams.ts'
import {
  FAKE_IPAD,
  FAKE_IPHONE,
  PERSONAL_TEAM
} from '@ui/services/engine/fake/fake-data.ts'
import { createFakeEngine } from '@ui/services/engine/fake/fake-engine.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'

const WORK = 'work@example.com'

const settled = async <T,>(
  hook: () => { isPending: boolean } & T,
  options: Parameters<typeof renderAppHook>[1] = {}
) => {
  const rendered = renderAppHook(hook, options)
  await waitFor(() => expect(rendered.result.current.isPending).toBe(false))
  return rendered.result.current
}

describe('query hooks over the fake Engine', () => {
  it('lists devices, accounts and catalog apps', async () => {
    expect((await settled(useDevices)).data?.map((d) => d.udid)).toEqual([
      FAKE_IPHONE,
      FAKE_IPAD
    ])
    expect((await settled(useAccounts)).data?.map((a) => a.id)).toEqual([
      WORK,
      'studio@example.com'
    ])
    expect((await settled(useCatalogApps)).data?.map((a) => a.id)).toEqual([
      'sidestore',
      'altstore-classic',
      'livecontainer-sidestore',
      'livecontainer',
      'delta',
      'ppsspp',
      'armsx2',
      'play',
      'manicemu',
      'aidoku',
      'tsumiru',
      'itorrent',
      'code',
      'bitwarden-authenticator',
      'twindesk',
      'openscreensharing',
      'reynard',
      'fladder',
      'ish',
      'linuxrunner',
      'andarium',
      'retroarch',
      'scummvm',
      'provenance',
      'dolphinios',
      'vcmi',
      'xenios',
      'utm',
      'utm-se',
      'stikdebug',
      'feather'
    ])
  })

  it('caches an unavailable app icon as null rather than undefined query data', async () => {
    const engine = createFakeEngineClient({
      delayMs: 0,
      overrides: { appIcon: async () => undefined }
    })

    const icon = await settled(
      () => useAppIcon('https://icons.example.com/missing.png'),
      { engine }
    )
    expect(icon.data).toBeNull()
    expect(icon.error).toBeNull()
  })

  it('passes cancellation from an unmounted icon query through to the Engine', async () => {
    let serverStarted: () => void = () => {}
    const started = new Promise<void>((resolve) => {
      serverStarted = resolve
    })
    let serverAborted = false
    const engine = createFakeEngineClient({
      delayMs: 0,
      overrides: {
        appIcon: (_url, signal) =>
          new Promise(() => {
            serverStarted()
            signal?.addEventListener(
              'abort',
              () => {
                serverAborted = true
              },
              { once: true }
            )
          })
      }
    })
    const rendered = renderAppHook(
      () => useAppIcon('https://icons.example.com/slow.png'),
      { engine }
    )

    await started
    rendered.unmount()
    await waitFor(() => expect(serverAborted).toBe(true))
  })

  it('passes cancellation from unmounted catalog and source queries through to the Engine', async () => {
    let started = 0
    let aborted = 0
    const waitForAbort = (signal?: AbortSignal) =>
      new Promise<never>(() => {
        started++
        signal?.addEventListener(
          'abort',
          () => {
            aborted++
          },
          { once: true }
        )
      })
    const engine = createFakeEngineClient({
      delayMs: 0,
      overrides: {
        catalogApps: (signal) => waitForAbort(signal),
        catalogReleases: (_appId, _channel, signal) => waitForAbort(signal),
        recommendedChannel: (_appId, _iosVersion, signal) =>
          waitForAbort(signal),
        listSources: (signal) => waitForAbort(signal),
        sourceApps: (signal) => waitForAbort(signal)
      }
    })
    const rendered = renderAppHook(
      () => {
        useCatalogApps()
        useCatalogReleases('sidestore')
        useRecommendedChannel('sidestore', '26.4')
        useSources()
        useSourceApps()
        return true
      },
      { engine }
    )

    await waitFor(() => expect(started).toBe(5))
    rendered.unmount()
    await waitFor(() => expect(aborted).toBe(5))
  })

  it('reads a device status, and surfaces a failure as an SignetError with its code', async () => {
    const ready = await settled(() => useDeviceStatus(FAKE_IPHONE))
    expect(ready.data?.info.productVersion).toBe('26.1')

    const untrusted = await settled(() => useDeviceStatus(FAKE_IPAD))
    expect(untrusted.error).toBeInstanceOf(SignetError)
    expect((untrusted.error as SignetError).code).toBe(
      ErrorCode.DeviceNotPaired
    )
  })

  it('waits for a device or account before asking', () => {
    const { result } = renderAppHook(() => ({
      status: useDeviceStatus(undefined),
      teams: useTeams(undefined),
      quota: useAppIdQuota(undefined),
      certificates: useCertificates(undefined),
      plan: usePlanInstall(undefined)
    }))
    for (const query of Object.values(result.current))
      expect(query.fetchStatus).toBe('idle')
  })

  it("reads an account's teams, quota and certificates, and the recommended channel", async () => {
    expect((await settled(() => useTeams(WORK))).data).toEqual({
      kind: 'teams',
      teams: [PERSONAL_TEAM]
    })
    expect(
      (await settled(() => useAppIdQuota({ accountId: WORK }))).data?.quota
    ).toEqual({ max: 10, available: 8 })
    const certificates = await settled(() =>
      useCertificates({ accountId: WORK })
    )
    expect(certificates.data?.certificates[0]?.expiresAt).toBeInstanceOf(Date)
    expect(
      (await settled(() => useRecommendedChannel('sidestore', '26.1'))).data
    ).toBe('stable')
    expect(
      (
        await settled(() =>
          usePlanInstall({
            udid: FAKE_IPHONE,
            accountId: WORK,
            source: { kind: 'catalog', appId: 'sidestore' }
          })
        )
      ).data?.team
    ).toEqual(PERSONAL_TEAM)
  })

  it('cancels the Engine-side inspection when a plan query loses its observer', async () => {
    let started: () => void = () => {}
    const serverStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    let serverAborted = false
    const engine = createFakeEngineClient({
      overrides: {
        planInstall: (_input, options) =>
          new Promise(() => {
            started()
            options?.signal?.addEventListener(
              'abort',
              () => {
                serverAborted = true
              },
              { once: true }
            )
          })
      }
    })
    const rendered = renderAppHook(
      () =>
        usePlanInstall({
          udid: FAKE_IPHONE,
          accountId: WORK,
          source: { kind: 'file', fileId: '/picked/My App.ipa' }
        }),
      { engine }
    )
    await serverStarted

    rendered.unmount()

    await vi.waitFor(() => expect(serverAborted).toBe(true))
  })

  it('cancels a Preload row inspection when the row query loses its observer', async () => {
    let started: () => void = () => {}
    const serverStarted = new Promise<void>((resolve) => {
      started = resolve
    })
    let serverAborted = false
    const engine = createFakeEngineClient({
      overrides: {
        planInstall: (_input, options) =>
          new Promise(() => {
            started()
            options?.signal?.addEventListener(
              'abort',
              () => {
                serverAborted = true
              },
              { once: true }
            )
          })
      }
    })
    const rendered = renderAppHook(
      () =>
        usePreloadRows(
          [
            {
              id: 'one',
              label: 'My App.ipa',
              source: { kind: 'file', fileId: '/picked/My App.ipa' }
            }
          ],
          { udid: FAKE_IPHONE, accountId: WORK }
        ),
      { engine }
    )
    await serverStarted

    rendered.unmount()

    await vi.waitFor(() => expect(serverAborted).toBe(true))
  })

  it('keys one inspection download like TanStack Query regardless of property order', () => {
    expect(
      planDownloadKey({
        udid: FAKE_IPHONE,
        accountId: WORK,
        source: { kind: 'catalog', appId: 'sidestore', channel: 'stable' }
      })
    ).toBe(
      planDownloadKey({
        source: { channel: 'stable', appId: 'sidestore', kind: 'catalog' },
        accountId: WORK,
        udid: FAKE_IPHONE
      })
    )
  })

  it('carries inspection download bytes into the Preload row', async () => {
    const engine = createFakeEngineClient({
      overrides: {
        planInstall: (_input, options) => {
          options?.onProgress?.({ received: 12_000_000, total: 24_000_000 })
          return new Promise(() => {})
        }
      }
    })
    const rendered = renderAppHook(
      () =>
        usePreloadRows(
          [
            {
              id: 'one',
              label: 'My App.ipa',
              source: { kind: 'url', url: 'https://example.com/My%20App.ipa' }
            }
          ],
          { udid: FAKE_IPHONE, accountId: WORK }
        ),
      { engine }
    )

    await waitFor(() => {
      const row = rendered.result.current[0]
      expect(row?.status).toBe('downloading')
      expect(
        row?.downloadKey ? planDownload(row.downloadKey) : undefined
      ).toEqual({ received: 12_000_000, total: 24_000_000 })
    })
  })

  it('carries inspection download bytes into a standalone plan query', async () => {
    const engine = createFakeEngineClient({
      overrides: {
        planInstall: (_input, options) => {
          options?.onProgress?.({ received: 6_000_000, total: 24_000_000 })
          return new Promise(() => {})
        }
      }
    })
    const rendered = renderAppHook(
      () =>
        usePlanInstall({
          udid: FAKE_IPHONE,
          accountId: WORK,
          source: { kind: 'url', url: 'https://example.com/My%20App.ipa' }
        }),
      { engine }
    )

    await waitFor(() => {
      const key = rendered.result.current.downloadKey
      expect(key ? planDownload(key) : undefined).toEqual({
        received: 6_000_000,
        total: 24_000_000
      })
    })
  })

  it('clears inspection bytes once planning finishes, so a later inspection cannot reuse them', async () => {
    const base = createFakeEngine({})
    const engine = createFakeEngineClient({
      overrides: {
        planInstall: (input, options) => {
          options?.onProgress?.({ received: 12_000_000, total: 24_000_000 })
          return base.planInstall(input, options)
        }
      }
    })
    const rendered = renderAppHook(
      () =>
        usePreloadRows(
          [
            {
              id: 'one',
              label: 'My App.ipa',
              source: { kind: 'url', url: 'https://example.com/My%20App.ipa' }
            }
          ],
          { udid: FAKE_IPHONE, accountId: WORK }
        ),
      { engine }
    )

    await waitFor(() =>
      expect(rendered.result.current[0]?.status).toBe('ready')
    )
    const key = rendered.result.current[0]?.downloadKey
    expect(key).toBeTruthy()
    expect(key ? planDownload(key) : undefined).toBeUndefined()
  })

  it('answers "sign-in needed" for an expired session, as data rather than a failure', async () => {
    const rendered = renderAppHook(() => useTeams(WORK), {
      scenario: 'two-factor'
    })
    await waitFor(() =>
      expect(rendered.result.current.data).toEqual({ kind: 'sign-in-needed' })
    )
    expect(rendered.result.current.error).toBeNull()
  })

  it('keys every account query under the account, so one invalidation refreshes them all', () => {
    const accountKey = queryKeys.accounts[0]
    for (const key of [
      queryKeys.teams(WORK),
      queryKeys.appIdQuota({ accountId: WORK }),
      queryKeys.certificates({ accountId: WORK, teamId: 'T' })
    ])
      expect(key[0]).toBe(accountKey)
  })
})

describe('uniqueDevices', () => {
  it('lists a device on USB and Wi-Fi once, by its USB link', () => {
    const devices = uniqueDevices([
      { udid: 'A', deviceId: 1, connectionType: 'network' },
      { udid: 'A', deviceId: 2, connectionType: 'usb' },
      { udid: 'B', deviceId: 3, connectionType: 'network' }
    ])
    expect(devices.map((device) => device.deviceId)).toEqual([2, 3])
    expect(devices.map((device) => device.connections)).toEqual([
      ['network', 'usb'],
      ['network']
    ])
  })
})
