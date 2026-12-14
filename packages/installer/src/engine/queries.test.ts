import { describe, expect, it, vi } from 'vitest'

import {
  ACCOUNT,
  FREE_TEAM,
  inspectionFor,
  installedApp,
  ipaFile,
  OTHER_TEAM,
  profile,
  UDID
} from '@installer/__tests__/fakes.ts'
import { createHarness } from '@installer/__tests__/harness.ts'
import { ErrorCode } from '@signet/kernel'

describe('engine queries', () => {
  it('previews an install without writing to Apple or the device', async () => {
    const h = createHarness({
      device: {
        profiles: [profile('P1', FREE_TEAM.id, 'com.a')],
        installed: new Map([['com.a', installedApp('com.a')]])
      },
      signerIds: { 'mine.ipa': 'com.SideStore.SideStore' }
    })
    const plan = await h.engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: { kind: 'file', file: ipaFile('mine.ipa') }
    })
    expect(plan.identity.newMainBundleId).toBe(
      `com.SideStore.SideStore.${FREE_TEAM.id}`
    )
    expect(plan.appIds.create).toEqual([plan.identity.newMainBundleId])
    expect(plan.freeSlots).toEqual({
      occupied: [{ bundleId: 'com.a' }],
      limit: 3
    })
    expect(plan.certificate).toEqual({
      stored: false,
      reusable: false,
      onTeam: 0
    })
    expect(plan.sharesCertificate).toBe(true)
    expect(plan.compatibility).toBeUndefined()
    expect(h.apple.calls.created).toEqual([])
    expect(h.apple.calls.registered).toEqual([])
    expect(h.apple.calls.provisioned).toEqual([])
    expect(h.devices.calls.uninstalled).toEqual([])
    expect(h.devices.calls.closed).toBe(1)
  })

  it('previews a reviewed unsigned catalog app with its main-executable memory capability', async () => {
    const plan = await createHarness().engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: { kind: 'catalog', appId: 'reynard' }
    })

    expect(plan.identity.bundles[0]).toMatchObject({
      increasedMemoryLimit: true
    })
    expect(plan.identity.bundles.slice(1)).not.toContainEqual(
      expect.objectContaining({ increasedMemoryLimit: true })
    )
  })

  it('previews a replacement identity before installation', async () => {
    const plan = await createHarness().engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: {
        kind: 'file',
        file: ipaFile('mine.ipa'),
        customize: {
          displayName: 'Custom App',
          bundleId: 'dev.signet.custom'
        }
      }
    })

    expect(plan.identity.newMainBundleId).toBe('dev.signet.custom')
    expect(plan.identity.bundles[0]?.name).toBe('Custom App')
    expect(plan.appIds.create).toEqual(['dev.signet.custom'])
  })

  it('previews required catalog extensions even when stripping was requested', async () => {
    const h = createHarness()
    const inspect = h.signer.signer.inspect.bind(h.signer.signer)
    h.signer.signer.inspect = async (ipa, signal) => {
      const inspection = await inspect(ipa, signal)

      return {
        ...inspection,
        nested: [
          {
            path: 'PlugIns/Required.appex',
            kind: 'appex' as const,
            identifier: `${inspection.app.identifier}.required`,
            name: 'Required'
          }
        ]
      }
    }

    const plan = await h.engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: {
        kind: 'catalog',
        appId: 'code',
        customize: { stripExtensions: true }
      }
    })

    expect(plan.identity.bundles).toHaveLength(2)
    expect(plan.appIds.create).toHaveLength(2)
  })

  it('uses the direct-download host when previewing a link', async () => {
    const h = createHarness()
    const url = 'https://example.com/apps/Thing.ipa?token=secret'
    const controller = new AbortController()
    const onProgress = vi.fn()
    const plan = await h.engine.planInstall(
      {
        udid: UDID,
        accountId: ACCOUNT,
        source: { kind: 'url', url, sha256: 'a'.repeat(64) }
      },
      { signal: controller.signal, onProgress }
    )

    expect(plan.identity.newMainBundleId).toBe(
      `com.example.app.${FREE_TEAM.id}`
    )
    expect(plan.downloadSha256).toBe(
      'fcab7fcc2b4cffd9bb45003bfc2e468a04ef6f77ca8200a7341f027631584d25'
    )
    expect(h.directCalls).toEqual([
      {
        request: { url, sha256: 'a'.repeat(64) },
        options: { signal: controller.signal, onProgress: expect.any(Function) }
      }
    ])
  })

  it('marks an inspection download complete only after the download finishes', async () => {
    const h = createHarness({
      directDownloads: {
        download: async (_request, options) => {
          options?.onProgress?.({ received: 2 })
          return {
            file: ipaFile('direct.ipa'),
            sha256: 'b'.repeat(64),
            cached: false
          }
        }
      }
    })
    const progress: {
      received: number
      total?: number | undefined
      complete?: boolean | undefined
    }[] = []

    await h.engine.planInstall(
      {
        udid: UDID,
        accountId: ACCOUNT,
        source: { kind: 'url', url: 'https://example.com/direct.ipa' }
      },
      { onProgress: (update) => progress.push({ ...update }) }
    )

    expect(progress).toEqual([{ received: 2 }, { received: 2, complete: true }])
  })

  it('passes its cancellation signal to a catalog inspection download', async () => {
    const h = createHarness()
    const controller = new AbortController()
    const onProgress = vi.fn()

    await h.engine.planInstall(
      {
        udid: UDID,
        accountId: ACCOUNT,
        source: { kind: 'catalog', appId: 'sidestore' }
      },
      { signal: controller.signal, onProgress }
    )

    expect(h.catalog.calls.resolveSignals).toEqual([controller.signal])
    expect(h.catalog.calls.downloadOptions).toEqual([
      { signal: controller.signal, onProgress: expect.any(Function) }
    ])
  })

  it('says which version is on the device when the app is already installed', async () => {
    const bundleId = `com.example.game.${FREE_TEAM.id}`
    const h = createHarness({
      device: {
        installed: new Map([
          [bundleId, { ...installedApp(bundleId), shortVersion: '1.2' }]
        ])
      },
      signerIds: { 'game.ipa': 'com.example.game' }
    })
    const plan = await h.engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: { kind: 'file', file: ipaFile('game.ipa') }
    })
    expect(plan.installedVersion).toBe('1.2')

    const fresh = await createHarness().engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: { kind: 'file', file: ipaFile('game.ipa') }
    })
    expect(fresh.installedVersion).toBeUndefined()
  })

  it('reports an app the device cannot run without failing the plan', async () => {
    const h = createHarness({ device: { deviceClass: 'iPad' } })
    h.signer.signer.inspect = async () => {
      const inspection = inspectionFor('com.example.legacy')

      return {
        ...inspection,
        app: { ...inspection.app, architectures: ['armv7'] }
      }
    }
    const plan = await h.engine.planInstall({
      udid: UDID,
      accountId: ACCOUNT,
      source: { kind: 'file', file: ipaFile('legacy.ipa') }
    })
    expect(plan.compatibility).toEqual({
      code: ErrorCode.NoArm64Build,
      data: { architectures: ['armv7'], supported: ['arm64', 'arm64e'] }
    })
    expect(plan.identity.newMainBundleId).toBe(
      `com.example.legacy.${FREE_TEAM.id}`
    )
    expect(h.apple.calls.provisioned).toEqual([])
  })

  it('passes cancellation into catalog and source network work', async () => {
    const h = createHarness()
    const controller = new AbortController()
    const signal = controller.signal
    Object.assign(h.catalog.catalog, {
      manifest: async (requested?: AbortSignal) => {
        h.catalog.calls.manifestSignals.push(requested)
        return {
          version: 1,
          apps: [
            {
              id: 'sidestore',
              name: 'SideStore',
              bundleId: 'com.SideStore.SideStore',
              kind: 'sidestore',
              channels: {
                stable: {
                  github: { owner: 'SideStore', repo: 'SideStore' },
                  asset: 'SideStore.ipa'
                }
              }
            }
          ]
        }
      }
    })

    await h.engine.catalogApps(signal)
    await h.engine.recommendedChannel('sidestore', '26.4', signal)
    await h.engine.catalogReleases('sidestore', 'stable', signal)
    await h.engine.listSources(signal)
    await h.engine.sourceApps(signal)
    await h.engine.checkSource('https://example.com/apps.json', signal)
    await h.engine.addSource('https://example.com/apps.json', signal)
    await h.engine.refreshSources(undefined, signal)

    expect(h.catalog.calls.manifestSignals).toEqual([signal, signal])
    expect(h.catalog.calls.recommendedSignals).toEqual([signal])
    expect(h.catalog.calls.resolveSignals).toEqual([signal])
    expect(h.catalog.calls.sourceSignals).toEqual({
      list: [signal],
      apps: [signal],
      check: [signal],
      add: [signal],
      refresh: [signal]
    })
  })

  it('never asks for a team: an open choice is installer.team_required', async () => {
    const h = createHarness({ apple: { teams: [FREE_TEAM, OTHER_TEAM] } })
    await expect(
      h.engine.appIdQuota({ accountId: ACCOUNT })
    ).rejects.toMatchObject({ code: ErrorCode.TeamRequired })
    const usage = await h.engine.appIdQuota({
      accountId: ACCOUNT,
      teamId: OTHER_TEAM.id
    })
    expect(usage.team).toEqual(OTHER_TEAM)
    expect(usage.quota.available).toBe(10)
  })
})
