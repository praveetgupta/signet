import { Alert, Button, Modal } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import type { DownloadCacheStats } from '@signet/rpc'
import { useClearDownloadCache } from '@ui/hooks/queries/use-download-cache.ts'

type ClearCacheDialogProps = {
  onCleared: (removed: DownloadCacheStats) => void
  onClose: () => void
}

/** Asks before deleting every cached download and interrupted-download remainder. */
export const ClearCacheDialog = ({
  onCleared,
  onClose
}: ClearCacheDialogProps) => {
  const { t } = useTranslation()
  const clear = useClearDownloadCache()
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen && !clear.isPending) onClose()
  }
  const onConfirm = () =>
    clear.mutate(undefined, {
      onSuccess: (removed) => {
        if (removed) onCleared(removed)
        onClose()
      }
    })

  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={onOpenChange}>
        <Modal.Container placement="center">
          <Modal.Dialog role="alertdialog">
            <Modal.Header>
              <Modal.Heading>{t('settings.cache.confirmTitle')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-3">
              <p className="text-sm">{t('settings.cache.confirmBody')}</p>
              {clear.isError ? (
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>
                      {t('settings.cache.error')}
                    </Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
            </Modal.Body>
            <Modal.Footer className="flex justify-end gap-2">
              <Button
                variant="tertiary"
                onPress={onClose}
                isDisabled={clear.isPending}
              >
                {t('prompts.cancel')}
              </Button>
              <Button
                variant="danger"
                onPress={onConfirm}
                isPending={clear.isPending}
                autoFocus
              >
                {t('settings.cache.clear')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
