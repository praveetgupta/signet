import { useTranslation } from 'react-i18next'

import { AUTHOR, COPYRIGHT_YEAR } from '@ui/components/shell/constants.ts'

/** Who made Signet, at the foot of the sidebar. */
export const AppCredit = () => {
  const { t } = useTranslation()

  return (
    <footer className="sidebar-credit flex flex-col gap-0.5 px-3 pt-3 text-muted text-xs">
      <p className="sidebar-credit-optional">{t('shell.credit.madeWith')}</p>
      <p>
        {t('shell.credit.copyright', { year: COPYRIGHT_YEAR, name: AUTHOR })}
      </p>
      <p className="sidebar-credit-optional">{t('shell.credit.upstream')}</p>
    </footer>
  )
}
