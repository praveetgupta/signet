import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { RowChips } from '@ui/features/preload/home/components/row-chips.tsx'
import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'
import { reportPlanDownload } from '@ui/hooks/queries/plan-downloads.ts'

const emptyCapabilities: CapabilityFacts = {
  usageDescriptions: [],
  backgroundModes: [],
  requiredDeviceCapabilities: [],
  bonjourServices: [],
  externalAccessoryProtocols: [],
  applicationQuerySchemes: [],
  urlSchemes: [],
  transportSecurity: {
    allowsArbitraryLoads: false,
    allowsArbitraryLoadsForMedia: false,
    allowsArbitraryLoadsInWebContent: false,
    allowsLocalNetworking: false,
    exceptionDomains: [],
    insecureExceptionDomains: []
  },
  entitlementKeys: [],
  activeEntitlementKeys: [],
  fileSharingEnabled: false,
  openingDocumentsInPlace: false,
  nestedPrivacyManifests: []
}

const readyCatalogRow = (): PreloadRow => ({
  item: {
    id: 'one',
    label: 'StikDebug',
    source: { kind: 'catalog', appId: 'stikdebug' }
  },
  status: 'ready',
  plan: {
    appIds: { create: ['com.stik.stikdebug.TEAM000001'], reuse: [] },
    identity: { bundles: [{}] },
    inspection: {
      app: { name: 'StikDebug' },
      capabilities: emptyCapabilities
    },
    sharesCertificate: false
  } as unknown as NonNullable<PreloadRow['plan']>
})

const row = (): PreloadRow => ({
  item: {
    id: 'one',
    label: 'Test app',
    source: { kind: 'url', url: 'https://example.com/test.ipa' }
  },
  status: 'downloading',
  downloadKey: 'test-download'
})

describe('RowChips inspection download progress', () => {
  it.each(['stikdebug', 'feather', 'reynard'] as const)(
    'says when %s gets only the pairing file',
    async (appId) => {
      const catalogRow = readyCatalogRow()
      if (catalogRow.item.source?.kind === 'catalog')
        catalogRow.item.source.appId = appId
      await renderInApp(<RowChips row={catalogRow} />)

      expect(screen.getByText(t('preload.row.pairingOnly'))).toBeDefined()
      expect(screen.queryByText(t('preload.row.pairing'))).toBeNull()
      expect(screen.queryByText(t('preload.row.certificate'))).toBeNull()
    }
  )

  it('shows localized bytes and an accessible progress bar', async () => {
    reportPlanDownload('test-download', {
      received: 12_000_000,
      total: 24_000_000
    })
    await renderInApp(<RowChips row={row()} />)

    expect(
      screen.getByText(
        t('downloadProgress.bytes', {
          received: '12 MB',
          total: '24 MB'
        })
      )
    ).toBeDefined()
    const bar = screen.getByRole('progressbar', {
      name: t('downloadProgress.label', { name: 'Test app' })
    })
    expect(bar.getAttribute('aria-valuenow')).toBe('50')
  })

  it('shows received bytes without a total and no bar', async () => {
    reportPlanDownload('test-download', { received: 12_000_000 })
    await renderInApp(<RowChips row={row()} />)

    expect(
      screen.getByText(
        t('downloadProgress.bytesUnknown', { received: '12 MB' })
      )
    ).toBeDefined()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('returns to checking once the download is complete', async () => {
    reportPlanDownload('test-download', {
      received: 24_000_000,
      complete: true
    })
    await renderInApp(<RowChips row={row()} />)

    expect(screen.getByText(t('downloadProgress.checking'))).toBeDefined()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})
