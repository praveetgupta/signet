import { useTranslation } from 'react-i18next'

import { RowChip } from '@ui/features/preload/home/components/row-chip.tsx'
import type { InstallPlan } from '@ui/services/engine/types.ts'

type InstallChipsProps = {
  plan: InstallPlan
  isPairingApp: boolean
  getsPairingOnly: boolean
  getsCertificate: boolean
}

/** What installing an app does on the device: new or an update, and the pairing file or certificate for a store. */
export const InstallChips = ({
  plan,
  isPairingApp,
  getsPairingOnly,
  getsCertificate
}: InstallChipsProps) => {
  const { t } = useTranslation()

  return (
    <>
      {plan.installedVersion ? (
        <RowChip tone="accent">
          {t('preload.row.updates', {
            from: plan.installedVersion,
            to: plan.inspection.app.version ?? ''
          })}
        </RowChip>
      ) : (
        <RowChip>{t('preload.row.new')}</RowChip>
      )}
      {isPairingApp ? (
        <RowChip tone="accent">{t('preload.row.pairing')}</RowChip>
      ) : null}
      {getsPairingOnly ? (
        <RowChip tone="accent">{t('preload.row.pairingOnly')}</RowChip>
      ) : null}
      {getsCertificate ? (
        <RowChip tone="accent">{t('preload.row.certificate')}</RowChip>
      ) : null}
    </>
  )
}
