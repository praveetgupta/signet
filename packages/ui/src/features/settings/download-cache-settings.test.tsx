import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'

describe('Download cache settings', () => {
  it('shows the cache size and clears it only after confirmation', async () => {
    const user = userEvent.setup()
    await renderApp('/settings')

    expect(
      await screen.findByText(
        t('settings.cache.size', { size: '24 MB', count: 2 })
      )
    ).toBeDefined()
    await user.click(
      screen.getByRole('button', { name: t('settings.cache.clear') })
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText(t('settings.cache.confirmBody'))
    ).toBeDefined()

    await user.click(
      within(dialog).getByRole('button', { name: t('settings.cache.clear') })
    )

    expect(
      await screen.findByText(
        t('settings.cache.cleared', { size: '24 MB', count: 2 })
      )
    ).toBeDefined()
    expect(
      await screen.findByText(
        t('settings.cache.size', { size: '0 MB', count: 0 })
      )
    ).toBeDefined()
  })
})
