import { useTranslation } from 'react-i18next'

import { AccessFacts } from '@ui/features/preload/home/components/access-facts.tsx'
import { InspectionChips } from '@ui/features/preload/home/components/inspection-chips.tsx'
import { InstallChips } from '@ui/features/preload/home/components/install-chips.tsx'
import { RowChip } from '@ui/features/preload/home/components/row-chip.tsx'
import {
  pairingCatalogApps,
  pairingOnlyCatalogApps
} from '@ui/features/preload/home/constants.ts'
import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'

type RowChipsProps = { row: PreloadRow }

/**
 * How far the Engine is with an app, then what installing it means: its App IDs, new or an update, the pairing. An
 * app saved as a signed .ipa says so instead: nothing of it goes on the device.
 */
export const RowChips = ({ row }: RowChipsProps) => {
  const { t } = useTranslation()
  const { status, plan, item } = row
  const customization = customizationOf(item.source)
  const customized = customization ? (
    <RowChip tone="accent">{t('preload.customize.customized')}</RowChip>
  ) : null
  if (status === 'waiting')
    return (
      <>
        {customized}
        <RowChip>{t('preload.row.waiting')}</RowChip>
      </>
    )
  if (status === 'checking' || status === 'downloading')
    return <InspectionChips row={row} customized={customized} />
  if (status !== 'ready' || !plan) return customized
  const appIds = plan.appIds.create.length + plan.appIds.reuse.length
  const extensions = Math.max(0, plan.identity.bundles.length - 1)
  const stripExtensions = customization?.stripExtensions === true
  const isPairingApp =
    item.source?.kind === 'catalog' && pairingCatalogApps.has(item.source.appId)
  const getsPairingOnly =
    item.source?.kind === 'catalog' &&
    pairingOnlyCatalogApps.has(item.source.appId)
  const access = (
    <AccessFacts
      name={customization?.displayName ?? plan.inspection.app.name}
      capabilities={plan.inspection.capabilities}
    />
  )

  return (
    <>
      {customized}
      {access}
      {stripExtensions ? (
        <RowChip tone="accent">{t('preload.customize.stripped')}</RowChip>
      ) : null}
      {item.source?.kind === 'url' && item.source.sha256 ? (
        <RowChip tone="accent">{t('preload.row.checksumVerified')}</RowChip>
      ) : null}
      <RowChip>
        {t('preload.row.appIds', {
          count: appIds,
          extensions
        })}
      </RowChip>
      {item.save ? (
        <RowChip tone="accent">{t('preload.row.savedOnComputer')}</RowChip>
      ) : (
        <InstallChips
          plan={plan}
          isPairingApp={isPairingApp}
          getsPairingOnly={getsPairingOnly}
          getsCertificate={
            item.source?.kind === 'catalog' &&
            plan.sharesCertificate &&
            !isPairingApp
          }
        />
      )}
    </>
  )
}
