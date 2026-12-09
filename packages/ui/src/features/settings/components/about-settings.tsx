import { Card } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { AboutLinkButton } from '@ui/features/settings/components/about-link-button.tsx'
import { aboutLinks } from '@ui/features/settings/constants.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

/** Version, licence, attribution and the public trust documents behind Signet. */
export const AboutSettings = () => {
  const { t } = useTranslation()
  const { appVersion } = useUiServices()

  return (
    <Card>
      <Card.Content className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold text-lg">{t('settings.about.title')}</h2>
          <p className="text-muted text-sm tabular-nums">
            {t('settings.about.version', { version: appVersion })}
          </p>
        </div>
        <p className="max-w-3xl">{t('settings.about.description')}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">{t('settings.about.legal')}</h3>
            <p className="text-muted text-sm">
              {t('settings.about.legalBody')}
            </p>
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">{t('settings.about.trust')}</h3>
            <p className="text-muted text-sm">
              {t('settings.about.trustBody')}
            </p>
          </section>
        </div>
        <div className="flex flex-wrap gap-2">
          {aboutLinks.map((link) => (
            <AboutLinkButton key={link.id} link={link} />
          ))}
        </div>
      </Card.Content>
    </Card>
  )
}
