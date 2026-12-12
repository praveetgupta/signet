import type { LanguageSetup, UiServices } from '@signet/ui'

/**
 * Keeps the native tray/menu-bar label in the renderer's language. The label crosses the bridge as text because the
 * main process owns no locale bundles; main still treats it as untrusted menu text and bounds it before use.
 */
export const syncTrayOpenLabel = (
  services: UiServices,
  language: LanguageSetup
): (() => void) => {
  const setOpenLabel = services.backgroundMode?.setOpenLabel
  if (!setOpenLabel) return () => undefined

  const logger = services.logger.child({ scope: 'desktop' })
  const sync = () => {
    void setOpenLabel(language.i18n.t('apps.auto.trayOpen')).catch(
      (error: unknown) => {
        logger.warn('could not localize the tray menu', { error })
      }
    )
  }

  sync()
  language.i18n.on('languageChanged', sync)

  return () => language.i18n.off('languageChanged', sync)
}
