import { Button } from '@heroui/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { StickyActions } from '@ui/components/sticky-actions.tsx'

type GuideNavProps = {
  onBack?: (() => void) | undefined
  onSkip?: (() => void) | undefined
  /** Skip's label when it isn't Skip this step (Not now). */
  skipLabel?: string | undefined
  onNext: () => void
  nextLabel: string
  isNextDisabled?: boolean
  /** More buttons beside Back (Check again). */
  extra?: ReactNode
}

/** A step's buttons: Back and anything extra at the start; Skip this step and the main button at the end. */
export const GuideNav = ({
  onBack,
  onSkip,
  skipLabel,
  onNext,
  nextLabel,
  isNextDisabled = false,
  extra
}: GuideNavProps) => {
  const { t } = useTranslation()

  return (
    <StickyActions>
      {onBack ? (
        <Button variant="ghost" onPress={onBack}>
          {t('guide.back')}
        </Button>
      ) : null}
      {extra}
      <span className="flex-1" />
      {onSkip ? (
        <Button variant="ghost" onPress={onSkip}>
          {skipLabel ?? t('guide.skip')}
        </Button>
      ) : null}
      <Button onPress={onNext} isDisabled={isNextDisabled}>
        {nextLabel}
      </Button>
    </StickyActions>
  )
}
