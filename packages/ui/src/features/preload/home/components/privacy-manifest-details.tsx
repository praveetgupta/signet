import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import { PrivacyEntryList } from '@ui/features/preload/home/components/privacy-entry-list.tsx'
import {
  type CapabilityFacts,
  plistLabel,
  privacyFactGroups
} from '@ui/features/preload/home/utils/capability-facts.ts'

type PrivacyManifestDetailsProps = {
  manifest: NonNullable<CapabilityFacts['privacyManifest']>
}

/** One valid or unreadable privacy manifest's factual contents, without repeating which bundle it came from. */
export const PrivacyManifestDetails = ({
  manifest
}: PrivacyManifestDetailsProps) => {
  const { t } = useTranslation()

  if (!manifest.valid)
    return (
      <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-sm">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        {t('preload.access.invalid')}
      </p>
    )

  const collectedEntries = manifest.collectedData.map((entry) => ({
    type: entry.type,
    badges: [
      ...(entry.linked === null
        ? []
        : [
            {
              text: t(
                entry.linked
                  ? 'preload.access.linkedToUser'
                  : 'preload.access.notLinkedToUser'
              )
            }
          ]),
      ...(entry.tracking
        ? [{ text: t('preload.access.usedForTracking'), warning: true }]
        : [])
    ],
    detailsLabel: t('preload.access.purposes'),
    details: entry.purposes
  }))
  const accessedEntries = manifest.accessedApis.map((entry) => ({
    type: entry.type,
    badges: [],
    detailsLabel: t('preload.access.reasons'),
    details: entry.reasons
  }))

  const declaredTracking =
    manifest.tracking || manifest.collectedData.some((entry) => entry.tracking)
  const empty =
    !declaredTracking &&
    manifest.trackingDomains.length === 0 &&
    manifest.collectedData.length === 0 &&
    manifest.accessedApis.length === 0

  return (
    <div className="flex flex-col gap-3">
      {empty ? (
        <p className="text-muted text-sm">
          {t('preload.access.emptyPrivacyManifest')}
        </p>
      ) : null}
      {declaredTracking || manifest.trackingDomains.length > 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-warning-soft-foreground text-sm">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          {t(
            declaredTracking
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
      {collectedEntries.length > 0 ? (
        <PrivacyEntryList
          label={plistLabel.collectedData}
          entries={collectedEntries}
        />
      ) : null}
      {accessedEntries.length > 0 ? (
        <PrivacyEntryList
          label={plistLabel.accessedApis}
          entries={accessedEntries}
        />
      ) : null}
    </div>
  )
}
