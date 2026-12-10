import { useTranslation } from 'react-i18next'

import type { TranslationKey } from '@ui/i18n/setup/types.ts'

type PageHeaderProps = {
  titleKey: TranslationKey
  descriptionKey?: TranslationKey
}

/** A page's title and optional one-line description. */
export const PageHeader = ({ titleKey, descriptionKey }: PageHeaderProps) => {
  const { t } = useTranslation()

  return (
    <div className="flex max-w-4xl flex-col gap-2 short:gap-1">
      <h1 className="font-semibold text-3xl tracking-[-0.04em] short:text-2xl lg:text-4xl lg:tracking-[-0.045em]">
        {t(titleKey)}
      </h1>
      {descriptionKey ? (
        <p className="text-base text-muted short:text-sm lg:text-lg">
          {t(descriptionKey)}
        </p>
      ) : null}
    </div>
  )
}
