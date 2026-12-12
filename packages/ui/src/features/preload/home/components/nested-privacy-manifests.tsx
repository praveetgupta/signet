import { useTranslation } from 'react-i18next'

import { PrivacyManifestDetails } from '@ui/features/preload/home/components/privacy-manifest-details.tsx'
import {
  CAPABILITY_LIST_LIMIT,
  type CapabilityFacts
} from '@ui/features/preload/home/utils/capability-facts.ts'

type NestedPrivacyManifestsProps = {
  manifests: CapabilityFacts['nestedPrivacyManifests']
}

/** Privacy manifests bundled inside frameworks, extensions and watch apps, attributed to their exact bundle path. */
export const NestedPrivacyManifests = ({
  manifests
}: NestedPrivacyManifestsProps) => {
  const { t } = useTranslation()
  const shown = manifests.slice(0, CAPABILITY_LIST_LIMIT)
  const more = manifests.length - shown.length

  return (
    <div className="min-w-0">
      <p className="mb-1 font-medium text-muted text-xs">
        {t('preload.access.nestedPrivacy')}
      </p>
      <ul className="flex flex-col gap-2">
        {shown.map((manifest) => (
          <li
            key={manifest.path}
            className="min-w-0 rounded-xl border border-divider px-3 py-2.5"
          >
            <code className="mb-2 block max-w-full break-all rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-muted text-xs">
              {manifest.path}
            </code>
            <PrivacyManifestDetails manifest={manifest} />
          </li>
        ))}
        {more > 0 ? (
          <li className="w-fit rounded-md bg-surface-secondary px-1.5 py-0.5 text-muted text-xs">
            +{more}
          </li>
        ) : null}
      </ul>
    </div>
  )
}
