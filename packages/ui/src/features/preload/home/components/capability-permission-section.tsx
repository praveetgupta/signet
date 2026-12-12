import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import { PermissionList } from '@ui/features/preload/home/components/permission-list.tsx'
import {
  type CapabilityFacts,
  plistLabel
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityPermissionSectionProps = {
  capabilities: CapabilityFacts
}

/** Permission prompts and background modes declared in the app's Info.plist. */
export const CapabilityPermissionSection = ({
  capabilities
}: CapabilityPermissionSectionProps) => {
  const { t } = useTranslation()

  return (
    <>
      <CapabilitySection title={t('preload.access.permissions')}>
        {capabilities.usageDescriptions.length > 0 ? (
          <>
            <PermissionList permissions={capabilities.usageDescriptions} />
            <p className="text-muted text-xs">
              {t('preload.access.appWrittenExplanations')}
            </p>
          </>
        ) : (
          <p className="text-muted text-sm">{t('preload.access.none')}</p>
        )}
      </CapabilitySection>
      {capabilities.backgroundModes.length > 0 ? (
        <CapabilitySection title={t('preload.access.background')}>
          <CapabilityValueList
            label={plistLabel.background}
            values={capabilities.backgroundModes}
          />
        </CapabilitySection>
      ) : null}
    </>
  )
}
