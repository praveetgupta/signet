import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  privacyFactGroups
} from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityPrivacySectionProps = {
  capabilities: CapabilityFacts
}

/** The app bundle's own privacy manifest, with absence and malformed data distinguished honestly. */
export const CapabilityPrivacySection = ({
  capabilities
}: CapabilityPrivacySectionProps) => {
  const { t } = useTranslation()
  const manifest = capabilities.privacyManifest

  if (!manifest)
    return (
      <CapabilitySection title={t('preload.access.privacy')}>
        <p className="text-muted text-sm">
          {t('preload.access.noPrivacyManifest')}
        </p>
      </CapabilitySection>
    )
  if (!manifest.valid)
    return (
      <CapabilitySection title={t('preload.access.privacy')}>
        <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-sm">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          {t('preload.access.invalid')}
        </p>
      </CapabilitySection>
    )

  return (
    <CapabilitySection title={t('preload.access.privacy')}>
      <div className="flex flex-col gap-3">
        {manifest.tracking || manifest.trackingDomains.length > 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-sm">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {t(
              manifest.tracking
                ? 'preload.access.trackingDeclared'
                : 'preload.access.trackingDomainsDeclared'
            )}
          </p>
        ) : null}
        {privacyFactGroups(manifest).map((group) => (
          <CapabilityValueList
            key={group.label}
            label={group.label}
            values={group.values}
          />
        ))}
      </div>
    </CapabilitySection>
  )
}
