import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { CheckingPlan } from '@ui/features/install/home/components/checking-plan.tsx'
import { reportPlanDownload } from '@ui/hooks/queries/plan-downloads.ts'

describe('CheckingPlan inspection download progress', () => {
  it('shows localized bytes and an accessible progress bar', async () => {
    await renderInApp(
      <CheckingPlan app="SideStore" downloadKey="test-install-download" />
    )
    expect(
      screen.getByText(t('install.plan.checking', { app: 'SideStore' }))
    ).toBeDefined()

    act(() =>
      reportPlanDownload('test-install-download', {
        received: 12_000_000,
        total: 24_000_000
      })
    )

    expect(
      screen.getByText(
        t('downloadProgress.bytes', { received: '12 MB', total: '24 MB' })
      )
    ).toBeDefined()
    const bar = screen.getByRole('progressbar', {
      name: t('downloadProgress.label', { name: 'SideStore' })
    })
    expect(bar.getAttribute('aria-valuenow')).toBe('50')
  })

  it('shows received bytes without a total and no bar', async () => {
    reportPlanDownload('test-install-download', { received: 12_000_000 })
    await renderInApp(
      <CheckingPlan app="SideStore" downloadKey="test-install-download" />
    )

    expect(
      screen.getByText(
        t('downloadProgress.bytesUnknown', { received: '12 MB' })
      )
    ).toBeDefined()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('returns to checking once the download is complete', async () => {
    reportPlanDownload('test-install-download', {
      received: 24_000_000,
      complete: true
    })
    await renderInApp(
      <CheckingPlan app="SideStore" downloadKey="test-install-download" />
    )

    expect(screen.getByText(t('downloadProgress.checking'))).toBeDefined()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})
