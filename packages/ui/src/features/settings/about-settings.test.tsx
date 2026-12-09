import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { aboutLinks } from '@ui/features/settings/constants.ts'

describe('About settings', () => {
  it('shows the running version, attribution, trust state and public documents', async () => {
    const user = userEvent.setup()
    const { links } = await renderApp('/settings', { appVersion: '1.2.3' })

    await user.click(
      await screen.findByRole('tab', { name: t('settings.tabs.about') })
    )

    expect(
      await screen.findByRole('heading', {
        name: t('settings.about.title')
      })
    ).toBeDefined()
    expect(
      screen.getByText(t('settings.about.version', { version: '1.2.3' }))
    ).toBeDefined()
    expect(screen.getByText(t('settings.about.legalBody'))).toBeDefined()
    expect(screen.getByText(t('settings.about.trustBody'))).toBeDefined()

    for (const link of aboutLinks) {
      await user.click(
        screen.getByRole('button', {
          name: t(`settings.about.links.${link.id}`)
        })
      )
    }

    expect(links.opened).toEqual(aboutLinks.map((link) => link.url))
  })
})
