import { Button, Modal, Spinner } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { toSignetError } from '@signet/kernel'
import { SourceAppDialog } from '@ui/features/preload/home/components/source-app-dialog.tsx'
import {
  catalogDescriptionKeys,
  SIDESTORE_CATALOG_APPS
} from '@ui/features/preload/home/constants.ts'
import type { BrowseEntry } from '@ui/features/preload/home/types.ts'
import { catalogEntry } from '@ui/features/preload/home/utils/catalog-entry.ts'
import { useCatalogReleases } from '@ui/hooks/queries/use-catalog-releases.ts'
import { useFormat } from '@ui/hooks/use-format.ts'
import { errorBodyKey, errorTitleKey } from '@ui/i18n/required-keys.ts'
import type { Channel, SourceAppVersion } from '@ui/services/engine/types.ts'

type CatalogAppDialogProps = {
  entry: BrowseEntry
  deviceIosVersion?: string | undefined
  isAdded: boolean
  onAdd: (entry: BrowseEntry, version: undefined, channel: Channel) => void
  onClose: () => void
}

/**
 * A catalog app's details: its latest release on each channel (looked up on GitHub when they open), shown like a
 * source app's, so a channel can be picked, added, or installed with SideStore.
 */
export const CatalogAppDialog = ({
  entry,
  deviceIosVersion,
  isAdded,
  onAdd,
  onClose
}: CatalogAppDialogProps) => {
  const { t } = useTranslation()
  const { date } = useFormat()
  const appId = entry.catalogApp?.id ?? ''
  const releases = useCatalogReleases(appId)
  const descriptionKey = catalogDescriptionKeys[appId]
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose()
  }
  const failure = releases.error ? toSignetError(releases.error) : undefined
  const releaseState = () => {
    if (releases.isPending)
      return (
        <p className="flex items-center gap-2 text-muted text-sm">
          <Spinner size="sm" />
          {t('preload.detail.loadingReleases')}
        </p>
      )
    if (failure)
      return (
        <div className="flex flex-col gap-1.5">
          <p className="font-medium text-sm">
            {t(errorTitleKey(failure.code))}
          </p>
          <p className="text-muted text-sm">{t(errorBodyKey(failure.code))}</p>
        </div>
      )

    return <p className="text-sm">{t('preload.detail.noReleases')}</p>
  }

  if (releases.data && releases.data.length > 0) {
    const data = releases.data
    const onAddVersion = (_entry: BrowseEntry, version: SourceAppVersion) => {
      onAdd(entry, undefined, version.channel ?? 'stable')
    }

    return (
      <SourceAppDialog
        deviceIosVersion={deviceIosVersion}
        entry={catalogEntry(
          entry,
          data,
          descriptionKey ? t(descriptionKey) : undefined,
          date
        )}
        isAdded={isAdded}
        onAdd={onAddVersion}
        onClose={onClose}
        canInstallWithSideStore={!SIDESTORE_CATALOG_APPS.has(appId)}
      />
    )
  }

  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
        <Modal.Container placement="center">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>{entry.name}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>{releaseState()}</Modal.Body>
            <Modal.Footer className="flex justify-end">
              <Button variant="tertiary" onPress={onClose}>
                {t('preload.detail.close')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
