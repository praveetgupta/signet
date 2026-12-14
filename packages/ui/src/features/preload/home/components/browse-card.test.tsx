import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { BrowseCard } from '@ui/features/preload/home/components/browse-card.tsx'
import type { BrowseEntry } from '@ui/features/preload/home/types.ts'
import type { CatalogApp } from '@ui/services/engine/types.ts'

const entry = (id = 'test'): BrowseEntry =>
  ({
    key: 'signet:test',
    name: 'Test app',
    bundleId: 'com.example.test',
    sourceId: 'signet',
    sourceName: 'Signet catalog',
    builtin: true,
    also: [],
    catalogApp: {
      id,
      name: 'Test app',
      bundleId: 'com.example.test',
      kind: 'app',
      minimumIos: '17.4',
      channels: {}
    } as CatalogApp
  }) as BrowseEntry

const noop = () => {}

const card = (iosVersion: string | undefined) => (
  <BrowseCard
    entry={entry()}
    deviceIosVersion={iosVersion}
    isAdded={false}
    onAdd={noop}
    onDetails={noop}
  />
)

describe('BrowseCard icons', () => {
  it('shows a validated icon image when the entry has one', async () => {
    const withIcon = {
      ...entry(),
      iconUrl: 'https://icons.example.com/test.png',
      tint: '#123456'
    }
    const { container } = await renderInApp(
      <BrowseCard
        entry={withIcon}
        deviceIosVersion="26.1"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    await waitFor(() =>
      expect(container.querySelector('span[style*="url("]')).not.toBeNull()
    )
  })

  it('falls back to the app letter without an icon link', async () => {
    const { container } = await renderInApp(card('26.1'))

    expect(container.querySelector('span[style*="url("]')).toBeNull()
    expect(screen.getByText('T')).toBeDefined()
  })
})

describe('BrowseCard compatibility', () => {
  it('warns before adding when the connected device is below the app minimum', async () => {
    await renderInApp(card('17.3'))

    expect(
      screen.getByText(
        t('compatibility.needsIos', { needs: '17.4', has: '17.3' })
      )
    ).toBeDefined()
  })

  it('does not warn when the device meets the minimum or its version is unknown', async () => {
    const compatible = await renderInApp(card('17.4'))
    expect(
      compatible.queryByText(
        t('compatibility.needsIos', { needs: '17.4', has: '17.4' })
      )
    ).toBeNull()
    compatible.unmount()

    const unknown = await renderInApp(card(undefined))
    expect(unknown.queryByText(/Needs iOS 17\.4/)).toBeNull()
  })
})

describe('BrowseCard catalog warnings', () => {
  it('shows both central LiveContainer + SideStore review warnings before Add', async () => {
    await renderInApp(
      <BrowseCard
        entry={entry('livecontainer-sidestore')}
        deviceIosVersion="17.4"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    expect(
      screen.getByText(t('preload.catalogWarnings.guestIsolation'))
    ).toBeDefined()
    expect(
      screen.getByText(t('preload.catalogWarnings.onDeviceAnisette'))
    ).toBeDefined()
  })

  it('shows the standalone LiveContainer isolation warning', async () => {
    await renderInApp(
      <BrowseCard
        entry={entry('livecontainer')}
        deviceIosVersion="17.4"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    expect(
      screen.getByText(t('preload.catalogWarnings.guestIsolation'))
    ).toBeDefined()
    expect(
      screen.queryByText(t('preload.catalogWarnings.onDeviceAnisette'))
    ).toBeNull()
  })

  it('shows Reynard search and debugging-download warnings before Add', async () => {
    await renderInApp(
      <BrowseCard
        entry={entry('reynard')}
        deviceIosVersion="17.4"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    expect(
      screen.getByText(t('preload.catalogWarnings.defaultGoogleSuggestions'))
    ).toBeDefined()
    expect(
      screen.getByText(t('preload.catalogWarnings.unverifiedDdi'))
    ).toBeDefined()
  })

  it('shows iTorrent swarm and analytics warnings before Add', async () => {
    await renderInApp(
      <BrowseCard
        entry={entry('itorrent')}
        deviceIosVersion="17.4"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    expect(
      screen.getByText(t('preload.catalogWarnings.swarmVisibility'))
    ).toBeDefined()
    expect(
      screen.getByText(t('preload.catalogWarnings.analyticsNoOptOut'))
    ).toBeDefined()
  })

  it('shows the PPSSPP unencrypted-network warning before Add', async () => {
    await renderInApp(
      <BrowseCard
        entry={entry('ppsspp')}
        deviceIosVersion="17.4"
        isAdded={false}
        onAdd={noop}
        onDetails={noop}
      />
    )

    expect(
      screen.getByText(t('preload.catalogWarnings.unencryptedNetworkFeatures'))
    ).toBeDefined()
  })
})
