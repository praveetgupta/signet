import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  plistLabel
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityRequirementsSectionProps = {
  capabilities: CapabilityFacts
}

/** Hardware and system features the IPA declares as required; App Store filtering uses them, but sideloading can bypass that gate. */
export const CapabilityRequirementsSection = ({
  capabilities
}: CapabilityRequirementsSectionProps) => {
  const { t } = useTranslation()
  if (capabilities.requiredDeviceCapabilities.length === 0) return null

  return (
    <CapabilitySection title={t('preload.access.requirements')}>
      <p className="text-muted text-sm">
        {t('preload.access.requirementsBody')}
      </p>
      <CapabilityValueList
        label={plistLabel.requirements}
        values={capabilities.requiredDeviceCapabilities}
      />
    </CapabilitySection>
  )
}
