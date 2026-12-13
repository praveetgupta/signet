// The website's screenshots, made on demand (`pnpm --filter @signet/ui screenshots`, in Playwright's Docker image so
// fonts match CI): the screens github.com/praveetgupta/signet shows, in English, light and dark. Skipped in every other run, and the
// images are never kept in the repository.
import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { compact } from '@signet/kernel'
import { screens } from '@ui/__tests__/screen-table.ts'
import { RELEASE_NOTES } from '@ui/features/whats-new/constants.ts'

const WEBSITE_SCREENS = [
  'install-home',
  'preload',
  'preload-save',
  'apps',
  'developer',
  'repair',
  'devices',
  'sidestore-qr'
] as const satisfies readonly (keyof typeof screens)[]

const MODES = ['light', 'dark'] as const
const APP_VERSION = RELEASE_NOTES[0]?.version
const ICONS_EXPECTED: Partial<
  Record<(typeof WEBSITE_SCREENS)[number], number>
> = {
  preload: 4,
  'preload-save': 4,
  apps: 2
}

const appIconsShown = () =>
  document.querySelectorAll('span[style*="background-image"]').length

describe.runIf(import.meta.env.VITE_WEBSITE_SCREENSHOTS === '1')(
  'website screenshots',
  () => {
    const cases = WEBSITE_SCREENS.flatMap((screen) =>
      MODES.map((mode) => [screen, mode] as const)
    )

    it.each(cases)('%s in %s mode', async (screen, mode) => {
      await screens[screen](compact({ mode, appVersion: APP_VERSION }))
      const icons = ICONS_EXPECTED[screen]
      if (icons)
        await expect
          .poll(appIconsShown, { timeout: 30_000 })
          .toBeGreaterThanOrEqual(icons)
      await page.screenshot({
        path: `website/${screen}${mode === 'dark' ? '-dark' : ''}.png`
      })
    })
  }
)
