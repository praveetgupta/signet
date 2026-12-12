import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  networkFactGroups
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityNetworkSectionProps = {
  capabilities: CapabilityFacts
}

/** File-sharing, local-service, link and app-integration declarations. */
export const CapabilityNetworkSection = ({
  capabilities
}: CapabilityNetworkSectionProps) => {
  const { t } = useTranslation()
  const fileFacts = [
    capabilities.fileSharingEnabled
      ? t('preload.access.fileSharing')
      : undefined,
    capabilities.openingDocumentsInPlace
      ? t('preload.access.openingDocuments')
      : undefined
  ].filter((fact): fact is string => fact !== undefined)
  const groups = networkFactGroups(capabilities)
  if (fileFacts.length === 0 && groups.length === 0) return null

  return (
    <CapabilitySection title={t('preload.access.network')}>
      {fileFacts.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {fileFacts.map((fact) => (
            <span
              key={fact}
              className="rounded-full bg-surface-secondary px-2 py-0.5 text-muted text-xs"
            >
              {fact}
            </span>
          ))}
        </div>
      ) : null}
      {groups.map((group) => (
        <CapabilityValueList
          key={group.label}
          label={group.label}
          values={group.values}
        />
      ))}
    </CapabilitySection>
  )
}
