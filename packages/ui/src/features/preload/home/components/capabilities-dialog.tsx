import { Button, Modal } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { CapabilityEntitlementSection } from '@ui/features/preload/home/components/capability-entitlement-section.tsx'
import { CapabilityNetworkSection } from '@ui/features/preload/home/components/capability-network-section.tsx'
import { CapabilityPermissionSection } from '@ui/features/preload/home/components/capability-permission-section.tsx'
import { CapabilityPrivacySection } from '@ui/features/preload/home/components/capability-privacy-section.tsx'
import { CapabilityRequirementsSection } from '@ui/features/preload/home/components/capability-requirements-section.tsx'
import { CapabilitySecuritySection } from '@ui/features/preload/home/components/capability-security-section.tsx'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilitiesDialogProps = {
  name: string
  capabilities: CapabilityFacts
  onClose: () => void
}

/** The privacy and capability facts found inside the IPA before the user starts installing it. */
export const CapabilitiesDialog = ({
  name,
  capabilities,
  onClose
}: CapabilitiesDialogProps) => {
  const { t } = useTranslation()
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose()
  }

  return (
    <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
      <Modal.Container placement="center" size="lg">
        <Modal.Dialog>
          <Modal.Header>
            <Modal.Heading>{t('preload.access.title', { name })}</Modal.Heading>
          </Modal.Header>
          <Modal.Body
            tabIndex={0}
            className="flex min-h-0 flex-col gap-4 overflow-y-auto focus-visible:outline-2 focus-visible:outline-focus"
          >
            <p className="text-muted text-sm">{t('preload.access.body')}</p>
            <CapabilityPermissionSection capabilities={capabilities} />
            <CapabilityRequirementsSection capabilities={capabilities} />
            <CapabilityNetworkSection capabilities={capabilities} />
            <CapabilityPrivacySection capabilities={capabilities} />
            <CapabilitySecuritySection capabilities={capabilities} />
            <CapabilityEntitlementSection capabilities={capabilities} />
          </Modal.Body>
          <Modal.Footer className="flex justify-end">
            <Button variant="tertiary" onPress={onClose}>
              {t('preload.detail.close')}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}
