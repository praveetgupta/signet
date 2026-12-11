import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderInApp } from '@ui/__tests__/hook-wrapper.tsx'
import { t } from '@ui/__tests__/test-i18n.ts'
import { ClearCacheDialog } from '@ui/features/settings/components/clear-cache-dialog.tsx'

const noop = () => {}

describe('ClearCacheDialog', () => {
  afterEach(() => vi.restoreAllMocks())

  it('does not warn about a pressable trigger it does not have', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await renderInApp(<ClearCacheDialog onCleared={noop} onClose={noop} />)
    await screen.findByText(t('settings.cache.confirmTitle'))

    expect(warn.mock.calls.flat().join(' ')).not.toContain('PressResponder')
  })
})
