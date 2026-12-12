import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { NestedPrivacyManifests } from '@ui/features/preload/home/components/nested-privacy-manifests.tsx'
import { PrivacyManifestDetails } from '@ui/features/preload/home/components/privacy-manifest-details.tsx'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityPrivacySectionProps = {
  capabilities: CapabilityFacts
}

/** Privacy manifests in the main app and its nested code bundles, with absence and malformed data distinguished honestly. */
export const CapabilityPrivacySection = ({
  capabilities
}: CapabilityPrivacySectionProps) => {
  const { t } = useTranslation()
  const manifest = capabilities.privacyManifest
  const nested = capabilities.nestedPrivacyManifests

  if (!manifest && nested.length === 0)
    return (
      <CapabilitySection title={t('preload.access.privacy')}>
        <p className="text-muted text-sm">
          {t('preload.access.noPrivacyManifest')}
        </p>
      </CapabilitySection>
    )

  return (
    <CapabilitySection title={t('preload.access.privacy')}>
      <div className="flex flex-col gap-4">
        {manifest ? (
          <PrivacyManifestDetails manifest={manifest} />
        ) : (
          <p className="text-muted text-sm">
            {t('preload.access.noMainPrivacyManifest')}
          </p>
        )}
        {nested.length > 0 ? (
          <NestedPrivacyManifests manifests={nested} />
        ) : null}
      </div>
    </CapabilitySection>
  )
}
