import { Button, Card } from '@heroui/react'
import { LockKeyhole, Smartphone, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AppLogo } from '@ui/components/shell/app-logo.tsx'
import { StickyActions } from '@ui/components/sticky-actions.tsx'
import { StepHeader } from '@ui/features/guide/components/step-header.tsx'
import { useGuideStep } from '@ui/features/guide/hooks/use-guide-step.ts'
import { LanguageSettings } from '@ui/features/settings/components/language-settings.tsx'

/** What the guide does and what to have at hand, the language, and Start or I know my way around. */
export const WelcomeStep = () => {
  const { t } = useTranslation()
  const { onContinue, onFinish } = useGuideStep()

  const needs = [
    { icon: Smartphone, text: t('guide.welcome.needDevice') },
    { icon: UserRound, text: t('guide.welcome.needAppleId') },
    { icon: LockKeyhole, text: t('guide.welcome.needPasscode') }
  ]

  return (
    <>
      <section className="relative overflow-hidden rounded-[2rem] border border-border/70 bg-gradient-to-br from-accent/16 via-surface to-surface-secondary shadow-sm">
        <div className="absolute -end-24 -top-28 size-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex items-center gap-8 p-7 lg:p-9 short:gap-5 short:p-4">
          <div className="min-w-0 flex-1">
            <StepHeader
              titleKey="guide.welcome.title"
              leadKey="guide.welcome.lead"
            />
          </div>
          <AppLogo className="hidden size-28 drop-shadow-xl sm:block lg:size-36 short:hidden" />
        </div>
      </section>
      <LanguageSettings />
      <Card className="short:gap-2 short:p-3">
        <Card.Content className="flex flex-col gap-4 short:gap-3">
          <h2 className="font-semibold">{t('guide.welcome.needTitle')}</h2>
          <div className="grid gap-3 short:gap-2 sm:grid-cols-3">
            {needs.map(({ icon: Icon, text }) => (
              <div
                key={text}
                className="flex min-w-0 items-start gap-3 rounded-2xl bg-surface-secondary p-4 short:gap-2 short:p-2"
              >
                <span className="rounded-full bg-accent-soft p-2 text-accent">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0 text-sm text-muted">{text}</span>
              </div>
            ))}
          </div>
        </Card.Content>
      </Card>
      <StickyActions>
        <Button variant="ghost" onPress={onFinish}>
          {t('guide.welcome.skipGuide')}
        </Button>
        <span className="flex-1" />
        <Button onPress={onContinue}>{t('guide.welcome.start')}</Button>
      </StickyActions>
    </>
  )
}
