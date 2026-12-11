import { describe, expect, it } from 'vitest'

import { appArtwork } from '@ui/features/apps/utils/app-artwork.ts'
import type {
  CatalogApp,
  InstalledApp,
  SourceApps
} from '@ui/services/engine/types.ts'

const catalogApp = (
  id: string,
  bundleId: string,
  iconUrl?: string,
  tint?: string
): CatalogApp =>
  ({
    id,
    name: id,
    bundleId,
    kind: 'app',
    channels: {},
    ...(iconUrl ? { iconUrl } : {}),
    ...(tint ? { tint } : {})
  }) as CatalogApp

const installed = (app: Partial<InstalledApp>): InstalledApp => ({
  bundleId: 'com.example.app.TEAM',
  name: 'App',
  teamId: 'TEAM',
  ...app
})

const sourceWith = (
  iconUrl: string | undefined,
  downloadUrl = 'https://example.com/app.ipa'
): SourceApps => ({
  sourceId: 'source',
  sourceName: 'Source',
  builtin: false,
  apps: [
    {
      bundleId: 'com.example.app',
      name: 'App',
      versions: [{ version: '1.0', downloadUrl }],
      ...(iconUrl ? { iconUrl } : {})
    }
  ]
})

describe('appArtwork', () => {
  it('uses the catalog app named by the installed origin, even when bundle ids are shared', () => {
    const app = installed({
      bundleId: 'com.kdt.livecontainer.TEAM',
      marker: {
        originalBundleId: 'com.kdt.livecontainer',
        origin: { kind: 'catalog', appId: 'livecontainer' }
      }
    })

    expect(
      appArtwork(
        app,
        [
          catalogApp(
            'livecontainer-sidestore',
            'com.kdt.livecontainer',
            'https://icons.example.com/combined.png'
          ),
          catalogApp(
            'livecontainer',
            'com.kdt.livecontainer',
            'https://icons.example.com/plain.png'
          )
        ],
        []
      )
    ).toEqual({ iconUrl: 'https://icons.example.com/plain.png' })
  })

  it('uses the exact source app an installed URL came from', () => {
    const app = installed({
      marker: {
        originalBundleId: 'com.example.app',
        origin: { kind: 'url', url: 'https://example.com/app.ipa' }
      }
    })

    expect(
      appArtwork(app, [], [sourceWith('https://icons.example.com/source.png')])
    ).toEqual({ iconUrl: 'https://icons.example.com/source.png' })
  })

  it('does not guess between ambiguous catalog variants with different artwork', () => {
    expect(
      appArtwork(
        installed({ bundleId: 'com.kdt.livecontainer.TEAM' }),
        [
          catalogApp(
            'livecontainer-sidestore',
            'com.kdt.livecontainer',
            'https://icons.example.com/combined.png'
          ),
          catalogApp(
            'livecontainer',
            'com.kdt.livecontainer',
            'https://icons.example.com/plain.png'
          )
        ],
        []
      )
    ).toEqual({})

    expect(
      appArtwork(
        installed({ bundleId: 'com.kdt.livecontainer.TEAM' }),
        [
          catalogApp(
            'livecontainer-sidestore',
            'com.kdt.livecontainer',
            'https://icons.example.com/same.png'
          ),
          catalogApp(
            'livecontainer',
            'com.kdt.livecontainer',
            'https://icons.example.com/same.png'
          )
        ],
        []
      )
    ).toEqual({ iconUrl: 'https://icons.example.com/same.png' })
  })

  it('matches catalog and source artwork by the original bundle identity after team renaming', () => {
    expect(
      appArtwork(
        installed({}),
        [
          catalogApp(
            'app',
            'com.example.app',
            'https://icons.example.com/catalog.png',
            '#123456'
          )
        ],
        [sourceWith('https://icons.example.com/source.png')]
      )
    ).toEqual({
      iconUrl: 'https://icons.example.com/catalog.png',
      tint: '#123456'
    })

    expect(appArtwork(installed({}), [], [sourceWith(undefined)])).toEqual({})
  })
})
