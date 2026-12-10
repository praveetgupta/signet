import { Alert } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { compatibilityIssue } from '@ui/features/install/utils/compatibility.ts'
import { errorTitleKey } from '@ui/i18n/required-keys.ts'
import type { InstallPlan } from '@ui/services/engine/types.ts'

type PlanCompatibilityProps = {
  readonly compatibility: NonNullable<InstallPlan['compatibility']>
}

/** Why the planned app cannot run on this device, before a run is allowed to start. */
export const PlanCompatibility = ({
  compatibility
}: PlanCompatibilityProps) => {
  const { t } = useTranslation()
  const issue = compatibilityIssue(compatibility)
  let detail: string | undefined
  if (issue.kind === 'needs-ios')
    detail = t('compatibility.needsIos', {
      needs: issue.needs,
      has: issue.has
    })
  else if (issue.detailKey) detail = t(issue.detailKey)

  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t(errorTitleKey(compatibility.code))}</Alert.Title>
        {detail ? <Alert.Description>{detail}</Alert.Description> : null}
      </Alert.Content>
    </Alert>
  )
}
