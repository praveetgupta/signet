import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'

const RELEASE = 'https://github.com/praveetgupta/signet/releases/tag/v9.9.9'

describe('Update settings', () => {
  it('shows an up-to-date updater and checks explicitly', async () => {
    const user = userEvent.setup()
    const updates = createFixedUpdateSource()
    await renderApp('/settings', { updates })

    expect(
      await screen.findByRole('heading', {
        name: t('updates.screen.label')
      })
    ).toBeDefined()
    expect(screen.getByText(t('settings.updates.upToDate'))).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('settings.updates.check') })
    )

    expect(updates.retries()).toBe(1)
  })

  it('shows a failed update after it is dismissed and opens its release page', async () => {
    const user = userEvent.setup()
    const updates = createFixedUpdateSource({
      phase: 'failed',
      version: '9.9.9',
      reason: 'connection reset',
      url: RELEASE
    })
    const { links } = await renderApp('/settings', { updates })

    await user.click(
      await screen.findByRole('button', { name: t('updates.failed.skip') })
    )
    expect(await screen.findByText(t('updates.failed.title'))).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('updates.failed.releasePage') })
    )
    await user.click(
      screen.getByRole('button', { name: t('settings.updates.check') })
    )

    expect(links.opened).toEqual([RELEASE])
    expect(updates.retries()).toBe(1)
  })

  it('shows a manual update after Later and opens its download', async () => {
    const user = userEvent.setup()
    const updates = createFixedUpdateSource({
      phase: 'manual',
      version: '9.9.9',
      packageType: 'msi',
      fileName: 'Signet-9.9.9-win-x64.msi',
      url: RELEASE
    })
    const { links } = await renderApp('/settings', { updates })

    await user.click(
      await screen.findByRole('button', { name: t('updates.manual.later') })
    )
    expect(
      await screen.findByText(t('updates.manual.title', { version: '9.9.9' }))
    ).toBeDefined()

    await user.click(
      screen.getByRole('button', {
        name: t('updates.manual.download', { version: '9.9.9' })
      })
    )

    expect(links.opened).toEqual([RELEASE])
  })

  it('shows the Apple silicon download for an Intel build after Later', async () => {
    const user = userEvent.setup()
    const updates = createFixedUpdateSource({
      phase: 'idle',
      nativeBuild: { url: RELEASE }
    })
    const { links } = await renderApp('/settings', { updates })

    await user.click(
      await screen.findByRole('button', {
        name: t('updates.nativeBuild.later')
      })
    )
    expect(
      await screen.findByText(t('updates.nativeBuild.title'))
    ).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('updates.nativeBuild.download') })
    )

    expect(links.opened).toEqual([RELEASE])
  })
})
