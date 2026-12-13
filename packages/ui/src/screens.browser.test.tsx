// Every main screen in a real browser, in every language checked (English, German for long words, Arabic right to
// left, Japanese, and the pseudo-locale for cut-off text): no translated text clipped, no text running out of its
// box, and no WCAG 2.2 AA violation that axe can find, in light and dark mode. No images are kept: the website's
// screenshots are made on demand (website-screens.browser.test.tsx, `pnpm --filter @signet/ui screenshots`).
import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { screens } from '@ui/__tests__/screen-table.ts'
import {
  accessibilityViolations,
  clippedTranslations,
  textOutsideItsBox
} from '@ui/__tests__/screens.ts'
import { t } from '@ui/__tests__/test-i18n.ts'
import type { LanguageId } from '@ui/i18n/languages/types.ts'

const LANGUAGES: readonly LanguageId[] = ['en', 'de', 'ar', 'ja', 'en-XA']

const SCREENS = Object.keys(screens) as (keyof typeof screens)[]

describe.each(LANGUAGES)('in %s', (language) => {
  it.each(SCREENS)('%s', async (screen) => {
    await screens[screen]({ language })

    expect(clippedTranslations()).toEqual([])
    expect(textOutsideItsBox()).toEqual([])
  })
})

describe('the minimum window', () => {
  it('keeps the install plan clear of the Install action at 900×600', async () => {
    await page.viewport(900, 600)
    try {
      await screens['install-home']({})
      const card = document.querySelector('main .card')
      const action = document.querySelector('main .button--primary')

      expect(card).not.toBeNull()
      expect(action).not.toBeNull()
      const cardBox = (card as HTMLElement).getBoundingClientRect()
      const actionBox = (action as HTMLElement).getBoundingClientRect()
      expect(cardBox.bottom).toBeLessThanOrEqual(actionBox.top)
    } finally {
      await page.viewport(1280, 800)
    }
  })

  it('keeps the Welcome requirements clear of Start at 900×600', async () => {
    await page.viewport(900, 600)
    try {
      await screens['guide-welcome']({})
      const title = [...document.querySelectorAll('main .card h2')].find(
        (element) => element.textContent === t('guide.welcome.needTitle')
      )
      const card = title?.closest('.card')
      const start = [...document.querySelectorAll('main button')].find(
        (element) => element.textContent === t('guide.welcome.start')
      )

      expect(card).not.toBeNull()
      expect(start).not.toBeNull()
      const cardBox = (card as HTMLElement).getBoundingClientRect()
      const startBox = (start as HTMLElement).getBoundingClientRect()
      expect(cardBox.bottom).toBeLessThanOrEqual(startBox.top)
    } finally {
      await page.viewport(1280, 800)
    }
  })
})

describe('checkbox visibility', () => {
  it.each(['light', 'dark'] as const)(
    'has a drawn unchecked control in %s mode',
    async (mode) => {
      await screens['preload-customize']({ mode })
      const control = document.querySelector('[data-slot="checkbox-control"]')

      expect(control).not.toBeNull()
      const style = getComputedStyle(control as HTMLElement)
      expect(Number.parseFloat(style.borderTopWidth)).toBeGreaterThan(0)
      expect(style.borderTopColor).not.toBe('rgba(0, 0, 0, 0)')
    }
  )
})

describe('accessibility', () => {
  const cases = SCREENS.flatMap((screen) =>
    (['light', 'dark'] as const).map((mode) => [screen, mode] as const)
  )

  it.each(cases)('%s in %s mode', async (screen, mode) => {
    await screens[screen]({ mode })

    expect(await accessibilityViolations()).toEqual([])
  })

  it('right to left too', async () => {
    await screens['install-home']({ language: 'ar' })

    expect(await accessibilityViolations()).toEqual([])
  })

  it('isolates the Latin version in right-to-left chrome', async () => {
    await screens.preload({ language: 'ar' })
    const version = document.querySelector('bdi')

    expect(version).not.toBeNull()
    expect(getComputedStyle(version as HTMLElement).unicodeBidi).toBe('isolate')
  })
})
