import { describe, expect, it } from 'vitest'

import { catalogUpdate } from '@ui/features/apps/utils/catalog-update.ts'
import type { CatalogRelease, InstalledApp } from '@ui/services/engine/types.ts'

const release = (
  version: string,
  sha256: string,
  channel: 'stable' | 'nightly' = 'stable'
): CatalogRelease => ({
  channel,
  version,
  downloadUrl: `https://example.com/${version}/PPSSPP.ipa`,
  sha256
})

const installed = (
  version: string,
  origin: {
    readonly releaseVersion?: string
    readonly releaseSha256?: string
  },
  trustSha256?: string
): InstalledApp => ({
  bundleId: 'org.ppsspp.ppsspp.TEAM',
  name: 'PPSSPP',
  version,
  teamId: 'TEAM',
  marker: {
    originalBundleId: 'org.ppsspp.ppsspp',
    origin: {
      kind: 'catalog',
      appId: 'ppsspp',
      channel: 'stable',
      ...origin
    }
  },
  ...(trustSha256
    ? {
        record: {
          udid: 'udid',
          bundleId: 'org.ppsspp.ppsspp.TEAM',
          originalBundleId: 'org.ppsspp.ppsspp',
          name: 'PPSSPP',
          version,
          origin: {
            kind: 'catalog' as const,
            appId: 'ppsspp',
            channel: 'stable' as const,
            ...origin
          },
          trust: {
            kind: 'catalog' as const,
            appId: 'ppsspp',
            sha256: trustSha256
          },
          installedAt: '2026-12-09T10:00:00.000Z',
          keptKey: 'udid/org.ppsspp.ppsspp.TEAM.ipa'
        }
      }
    : {})
})

describe('catalogUpdate', () => {
  it('uses the installed asset checksum, not bundle numbering that differs from release tags', () => {
    // PPSSPP's v2.0 IPA says 20000.0.0 inside the bundle; comparing those numerically would hide every later v2.x.
    const app = installed(
      '20000.0.0',
      { releaseVersion: 'v2.0', releaseSha256: 'a'.repeat(64) },
      'a'.repeat(64)
    )

    expect(catalogUpdate(app, release('v2.1', 'b'.repeat(64))))?.toMatchObject({
      version: 'v2.1',
      replaces: 'org.ppsspp.ppsspp',
      catalog: { appId: 'ppsspp', channel: 'stable' }
    })
  })

  it('has no update while the catalog asset is byte-for-byte what was installed', () => {
    const app = installed(
      '20000.0.0',
      { releaseVersion: 'v2.0', releaseSha256: 'a'.repeat(64) },
      'a'.repeat(64)
    )

    expect(catalogUpdate(app, release('v2.0', 'a'.repeat(64)))).toBeUndefined()
  })

  it('does not treat a mutated or older stable asset as an update when the release version is recorded', () => {
    const app = installed(
      '20000.0.0',
      { releaseVersion: 'v2.0', releaseSha256: 'a'.repeat(64) },
      'a'.repeat(64)
    )

    expect(catalogUpdate(app, release('v2.0', 'b'.repeat(64)))).toBeUndefined()
    expect(catalogUpdate(app, release('v1.9', 'c'.repeat(64)))).toBeUndefined()
  })

  it('still treats a changed nightly checksum as an update because its version may not move', () => {
    const app = installed(
      '1.0',
      { releaseVersion: 'nightly', releaseSha256: 'a'.repeat(64) },
      'a'.repeat(64)
    )

    expect(
      catalogUpdate(app, release('nightly', 'b'.repeat(64), 'nightly'))?.version
    ).toBe('nightly')
  })

  it('uses this computer’s verified download checksum for marks made before release checksums', () => {
    const app = installed('1.0', {}, 'a'.repeat(64))

    expect(catalogUpdate(app, release('1.1', 'b'.repeat(64)))?.version).toBe(
      '1.1'
    )
    expect(catalogUpdate(app, release('1.0', 'a'.repeat(64)))).toBeUndefined()
  })

  it('falls back to the release version an older mark recorded', () => {
    const app = installed('20000.0.0', { releaseVersion: 'v2.0' })

    expect(catalogUpdate(app, release('v2.1', 'b'.repeat(64)))?.version).toBe(
      'v2.1'
    )
  })
})
