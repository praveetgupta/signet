import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { RowChips } from '@ui/features/preload/home/components/row-chips.tsx'
import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { reportPlanDownload } from '@ui/features/preload/home/utils/plan-downloads.ts'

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
  it('shows localized bytes and an accessible progress bar', async () => {
    reportPlanDownload('test-download', {
      received: 12_000_000,
      total: 24_000_000
    })
    await renderInApp(<RowChips row={row()} />)

    expect(
      screen.getByText(
        t('preload.row.downloadBytes', {
          received: '12 MB',
          total: '24 MB'
        })
      )
    ).toBeDefined()
    const bar = screen.getByRole('progressbar', {
      name: t('preload.row.downloadingApp', { name: 'Test app' })
    })
    expect(bar.getAttribute('aria-valuenow')).toBe('50')
  })
})
