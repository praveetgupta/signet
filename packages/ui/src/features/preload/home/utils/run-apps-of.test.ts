import { describe, expect, it } from 'vitest'

import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { runAppsOf } from '@ui/features/preload/home/utils/run-apps-of.ts'
import type { InstallPlan } from '@ui/services/engine/types.ts'

const SHA256 = 'a'.repeat(64)
const PINNED = 'b'.repeat(64)

const row = (sha256?: string): PreloadRow => ({
  item: {
    id: '1',
    label: 'Cool',
    source: {
      kind: 'url',
      url: 'https://example.com/Cool.ipa',
      ...(sha256 ? { sha256 } : {})
    }
  },
  status: 'ready',
  plan: {
    downloadSha256: PINNED,
    inspection: { app: { name: 'Cool', version: '1.0' } }
  } as InstallPlan
})

describe('runAppsOf', () => {
  it('pins an unchecksummed direct link to the inspected bytes', () => {
    const [app] = runAppsOf([row()])

    expect(app?.source).toMatchObject({ kind: 'url', sha256: PINNED })
  })

  it("carries a browsed app's display artwork into the run's UI metadata", () => {
    const artwork = {
      iconUrl: 'https://icons.example.com/app.png',
      tint: '#123456'
    }
    const browsed = { ...row(), item: { ...row().item, ...artwork } }
    const [app] = runAppsOf([browsed])

    expect(app).toMatchObject(artwork)
    expect(app?.source).not.toHaveProperty('iconUrl')
    expect(app?.source).not.toHaveProperty('tint')
  })

  it("keeps the publisher's checksum when the link already had one", () => {
    const [app] = runAppsOf([row(SHA256)])

    expect(app?.source).toMatchObject({ kind: 'url', sha256: SHA256 })
  })
})
