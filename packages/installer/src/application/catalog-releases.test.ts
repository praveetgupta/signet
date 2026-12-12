import { describe, expect, it } from 'vitest'

import { createHarness } from '@installer/__tests__/harness.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

const release = { github: { owner: 'example', repo: 'app' }, asset: 'App.ipa' }

describe('catalogReleases', () => {
  it('gives the latest release of each channel the app has, with its .ipa link', async () => {
    const harness = createHarness()

    Object.assign(harness.catalog.catalog, {
      manifest: async () => ({
        version: 1,
        apps: [
          {
            id: 'stikdebug',
            name: 'StikDebug',
            bundleId: 'com.stik.stikdebug',
            kind: 'app',
            channels: { stable: release }
          }
        ]
      })
    })

    expect(await harness.engine.catalogReleases('stikdebug')).toEqual([
      expect.objectContaining({
        channel: 'stable',
        version: '1.0',
        downloadUrl: 'https://example.com/a.ipa',
        sha256: 'a'.repeat(64)
      })
    ])
    expect(harness.catalog.calls.resolved).toEqual(['stikdebug:stable'])
  })

  it('can answer one channel without asking GitHub about the other', async () => {
    const harness = createHarness()
    Object.assign(harness.catalog.catalog, {
      manifest: async () => ({
        version: 1,
        apps: [
          {
            id: 'sidestore',
            name: 'SideStore',
            bundleId: 'com.SideStore.SideStore',
            kind: 'sidestore',
            channels: { stable: release, nightly: release }
          }
        ]
      })
    })

    expect(await harness.engine.catalogReleases('sidestore', 'stable')).toEqual(
      [expect.objectContaining({ channel: 'stable' })]
    )
    expect(harness.catalog.calls.resolved).toEqual(['sidestore:stable'])
  })

  it('keeps a channel that answers when another fails', async () => {
    const harness = createHarness()
    Object.assign(harness.catalog.catalog, {
      manifest: async () => ({
        version: 1,
        apps: [
          {
            id: 'sidestore',
            name: 'SideStore',
            bundleId: 'com.SideStore.SideStore',
            kind: 'sidestore',
            channels: { stable: release, nightly: release }
          }
        ]
      }),
      resolve: async (appId: string, channel: 'stable' | 'nightly') => {
        if (channel === 'nightly') throw new Error('offline')
        return {
          appId,
          channel,
          version: '1.0',
          url: 'https://example.com/a.ipa',
          fileName: 'SideStore.ipa',
          sha256: 'a'.repeat(64),
          from: 'primary'
        }
      }
    })

    expect(await harness.engine.catalogReleases('sidestore')).toEqual([
      expect.objectContaining({ channel: 'stable', version: '1.0' })
    ])
  })

  it('does not turn cancellation into a per-channel failure', async () => {
    const harness = createHarness()
    const controller = new AbortController()
    controller.abort()
    Object.assign(harness.catalog.catalog, {
      manifest: async () => ({
        version: 1,
        apps: [
          {
            id: 'sidestore',
            name: 'SideStore',
            bundleId: 'com.SideStore.SideStore',
            kind: 'sidestore',
            channels: { stable: release, nightly: release }
          }
        ]
      }),
      resolve: async (
        appId: string,
        channel: 'stable' | 'nightly'
      ): Promise<never> => {
        harness.catalog.calls.resolved.push(`${appId}:${channel}`)
        throw new DOMException('cancelled', 'AbortError')
      }
    })

    await expect(
      harness.engine.catalogReleases('sidestore', undefined, controller.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(harness.catalog.calls.resolved).toEqual(['sidestore:stable'])
  })

  it('throws the failure when no channel can be read', async () => {
    const harness = createHarness()
    const rateLimited = new SignetError(ErrorCode.GithubRateLimited)
    Object.assign(harness.catalog.catalog, {
      manifest: async () => ({
        version: 1,
        apps: [
          {
            id: 'sidestore',
            name: 'SideStore',
            bundleId: 'com.SideStore.SideStore',
            kind: 'sidestore',
            channels: { stable: release, nightly: release }
          }
        ]
      }),
      resolve: async (
        _appId: string,
        channel: 'stable' | 'nightly'
      ): Promise<never> => {
        if (channel === 'stable') throw new Error('offline')
        throw rateLimited
      }
    })

    await expect(harness.engine.catalogReleases('sidestore')).rejects.toBe(
      rateLimited
    )
  })
})
