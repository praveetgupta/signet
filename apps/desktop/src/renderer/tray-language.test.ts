import { describe, expect, it, vi } from 'vitest'

import { syncTrayOpenLabel } from '@desktop/renderer/tray-language.ts'
import type { LanguageSetup, UiServices } from '@signet/ui'

const setup = ({
  label = 'Signet öffnen',
  setOpenLabel = vi.fn(async () => undefined)
}: {
  label?: string
  setOpenLabel?: ReturnType<typeof vi.fn>
} = {}) => {
  let languageChanged: (() => void) | undefined
  const language = {
    i18n: {
      t: vi.fn(() => label),
      on: vi.fn((_event: string, listener: () => void) => {
        languageChanged = listener
      }),
      off: vi.fn((_event: string, listener: () => void) => {
        if (listener === languageChanged) languageChanged = undefined
      })
    }
  } as unknown as LanguageSetup
  const warn = vi.fn()
  const services = {
    backgroundMode: { setOpenLabel },
    logger: { child: vi.fn(() => ({ warn })) }
  } as unknown as UiServices

  return {
    language,
    services,
    setOpenLabel,
    warn,
    emitLanguageChanged: () => languageChanged?.()
  }
}

describe('syncTrayOpenLabel', () => {
  it('sends the localized label immediately, after language changes, and stops cleanly', () => {
    const { language, services, setOpenLabel, emitLanguageChanged } = setup()

    const stop = syncTrayOpenLabel(services, language)

    expect(setOpenLabel).toHaveBeenLastCalledWith('Signet öffnen')
    emitLanguageChanged()
    expect(setOpenLabel).toHaveBeenCalledTimes(2)
    stop()
    expect(language.i18n.off).toHaveBeenCalledWith(
      'languageChanged',
      expect.any(Function)
    )
    emitLanguageChanged()
    expect(setOpenLabel).toHaveBeenCalledTimes(2)
  })

  it('does nothing where the host has no tray label bridge', () => {
    const { language, services } = setup()
    Object.assign(services, { backgroundMode: {} })

    expect(() => syncTrayOpenLabel(services, language)).not.toThrow()
    expect(language.i18n.on).not.toHaveBeenCalled()
  })

  it('logs a bridge failure without throwing into language selection', async () => {
    const error = new Error('ipc closed')
    const { language, services, warn } = setup({
      setOpenLabel: vi.fn(async () => {
        throw error
      })
    })

    syncTrayOpenLabel(services, language)
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce())
    expect(warn).toHaveBeenCalledWith('could not localize the tray menu', {
      error
    })
  })
})
