import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { BrowseCard } from '@ui/features/preload/home/components/browse-card.tsx'
import type { BrowseEntry } from '@ui/features/preload/home/types.ts'
import type { CatalogApp } from '@ui/services/engine/types.ts'

const entry = (): BrowseEntry =>
  ({
    key: 'signet:test',
    name: 'Test app',
    bundleId: 'com.example.test',
    sourceId: 'signet',
    sourceName: 'Signet catalog',
    builtin: true,
    also: [],
    catalogApp: {
      id: 'test',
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

describe('BrowseCard compatibility', () => {
  it('warns before adding when the connected device is below the app minimum', async () => {
    await renderInApp(card('17.3'))

    expect(
      screen.getByText(
        t('preload.problem.needsIos', { needs: '17.4', has: '17.3' })
      )
    ).toBeDefined()
  })

  it('does not warn when the device meets the minimum or its version is unknown', async () => {
    const compatible = await renderInApp(card('17.4'))
    expect(
      compatible.queryByText(
        t('preload.problem.needsIos', { needs: '17.4', has: '17.4' })
      )
    ).toBeNull()
    compatible.unmount()

    const unknown = await renderInApp(card(undefined))
    expect(unknown.queryByText(/Needs iOS 17\.4/)).toBeNull()
  })
})
