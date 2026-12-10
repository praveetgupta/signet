import { useTranslation } from 'react-i18next'

import type { TranslationKey } from '@ui/i18n/setup/types.ts'

type StepHeaderProps = {
  titleKey: TranslationKey
  leadKey: TranslationKey
}

/** A step's title and what it's for. */
export const StepHeader = ({ titleKey, leadKey }: StepHeaderProps) => {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-2 short:gap-1">
      <h1 className="text-balance font-semibold text-4xl tracking-[-0.045em] short:text-3xl">
        {t(titleKey)}
      </h1>
      <p className="max-w-3xl text-lg text-muted short:text-base">
        {t(leadKey)}
      </p>
    </div>
  )
}
