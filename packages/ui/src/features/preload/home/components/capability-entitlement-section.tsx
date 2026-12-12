import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  notableEntitlements,
  plistLabel
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityEntitlementSectionProps = {
  capabilities: CapabilityFacts
}

/** Active entitlements which meaningfully change what the app may do. */
export const CapabilityEntitlementSection = ({
  capabilities
}: CapabilityEntitlementSectionProps) => {
  const { t } = useTranslation()
  const entitlements = notableEntitlements(capabilities)
  if (entitlements.length === 0) return null

  return (
    <CapabilitySection title={t('preload.access.entitlements')}>
      <CapabilityValueList
        label={plistLabel.entitlements}
        values={entitlements}
      />
    </CapabilitySection>
  )
}
