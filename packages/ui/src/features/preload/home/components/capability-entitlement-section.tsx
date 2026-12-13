import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CapabilitySection } from '@ui/features/preload/home/components/capability-section.tsx'
import { CapabilityValueList } from '@ui/features/preload/home/components/capability-value-list.tsx'
import {
  type CapabilityFacts,
  capabilityProvisioningMayDrop,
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
  const debuggerAllowed =
    capabilities.activeEntitlementKeys.includes('get-task-allow')
  if (entitlements.length === 0) return null

  return (
    <CapabilitySection title={t('preload.access.entitlements')}>
      {debuggerAllowed ? (
        <p className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-accent-soft-foreground text-sm">
          <Info aria-hidden="true" className="size-4 shrink-0" />
          {t('preload.access.debuggerAllowed')}
        </p>
      ) : null}
      {capabilityProvisioningMayDrop(capabilities) ? (
        <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
          <Info aria-hidden="true" className="size-4 shrink-0" />
          {t('preload.access.provisioningCapabilityLoss')}
        </p>
      ) : null}
      <CapabilityValueList
        label={plistLabel.entitlements}
        values={entitlements}
      />
    </CapabilitySection>
  )
}
