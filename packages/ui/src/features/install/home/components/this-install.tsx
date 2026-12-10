import { Card } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { CheckingPlan } from '@ui/features/install/home/components/checking-plan.tsx'
import { PlanCompatibility } from '@ui/features/install/home/components/plan-compatibility.tsx'
import { PlanFacts } from '@ui/features/install/home/components/plan-facts.tsx'
import { Waiting } from '@ui/features/install/home/components/waiting.tsx'
import type { PlanQuery } from '@ui/features/install/home/types.ts'

type ThisInstallProps = {
  plan: PlanQuery
  /** The plan isn't asked for until the device and the Apple ID are ready. */
  isWaiting: boolean
  /** The app being planned, named while it downloads. */
  app: string
}

/**
 * "This install": a compatibility warning when the device cannot run the app, the App IDs it uses and how many are
 * left this week, the free-app slots on the device, whether the certificate is reused, and the team. From the
 * Engine's read-only plan, read when the device, Apple ID or choice changes; never polled.
 */
export const ThisInstall = ({ plan, isWaiting, app }: ThisInstallProps) => {
  const { t } = useTranslation()
  const body = () => {
    if (isWaiting) return <Waiting>{t('install.plan.waiting')}</Waiting>
    if (plan.data)
      return (
        <div className="flex flex-col gap-4">
          {plan.data.compatibility ? (
            <PlanCompatibility compatibility={plan.data.compatibility} />
          ) : null}
          <PlanFacts plan={plan.data} />
        </div>
      )
    if (plan.error) return <Waiting>{t('install.plan.unavailable')}</Waiting>
    return <CheckingPlan app={app} downloadKey={plan.downloadKey} />
  }

  return (
    <Card className="short:gap-2 short:p-3">
      <Card.Header>
        <Card.Title>{t('install.plan.title')}</Card.Title>
      </Card.Header>
      <Card.Content>{body()}</Card.Content>
    </Card>
  )
}
