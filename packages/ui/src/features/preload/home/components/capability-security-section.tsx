import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  securityFactGroups
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilitySecuritySectionProps = {
  capabilities: CapabilityFacts
}

/** App Transport Security weakening declared by the IPA. */
export const CapabilitySecuritySection = ({
  capabilities
}: CapabilitySecuritySectionProps) => {
  const { t } = useTranslation()
  const groups = securityFactGroups(capabilities)

  return (
    <CapabilitySection title={t('preload.access.security')}>
      {groups.length > 0 ? (
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <CapabilityValueList
              key={group.label}
              label={group.label}
              values={group.values}
            />
          ))}
        </div>
      ) : (
        <p className="text-muted text-sm">
          {t('preload.access.noAtsExceptions')}
        </p>
      )}
    </CapabilitySection>
  )
}
