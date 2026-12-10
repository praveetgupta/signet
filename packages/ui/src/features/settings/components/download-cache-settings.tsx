import { Button, Card } from '@heroui/react'
import { useCallback, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { DownloadCacheStats } from '@signet/rpc'
import { ClearCacheDialog } from '@ui/features/settings/components/clear-cache-dialog.tsx'
import { SettingRow } from '@ui/features/settings/components/setting-row.tsx'
import { useDownloadCache } from '@ui/hooks/queries/use-download-cache.ts'
import { useFormat } from '@ui/hooks/use-format.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { isRunActive } from '@ui/state/active-run/run-view.ts'

/** How much disk space cached downloads use, with a guarded way to empty them. */
export const DownloadCacheSettings = () => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const cache = useDownloadCache()
  const { run } = useRun()
  const busy = isRunActive(run?.view)
  const [confirming, setConfirming] = useState(false)
  const [cleared, setCleared] = useState<DownloadCacheStats>()
  const openConfirmation = useCallback(() => setConfirming(true), [])
  const closeConfirmation = useCallback(() => setConfirming(false), [])
  const titleId = useId()
  if (cache.isPending || !cache.data) return null
  const { bytes, files } = cache.data

  return (
    <Card>
      <Card.Content className="flex flex-col gap-2">
        <h2 className="font-semibold text-lg">{t('settings.cache.title')}</h2>
        <div className="flex flex-col">
          <SettingRow
            titleId={titleId}
            title={t('settings.cache.rowTitle')}
            hint={busy ? t('settings.cache.busy') : t('settings.cache.hint')}
          >
            <div className="flex min-w-0 flex-col items-end gap-1.5">
              <span className="text-muted text-sm">
                {t('settings.cache.size', {
                  size: fileSize(bytes),
                  count: files
                })}
              </span>
              <Button
                variant="secondary"
                aria-describedby={titleId}
                isDisabled={bytes === 0 || busy}
                onPress={openConfirmation}
              >
                {t('settings.cache.clear')}
              </Button>
              {cleared ? (
                <span role="status" className="text-success text-xs">
                  {t('settings.cache.cleared', {
                    size: fileSize(cleared.bytes),
                    count: cleared.files
                  })}
                </span>
              ) : null}
            </div>
          </SettingRow>
        </div>
      </Card.Content>
      {confirming ? (
        <ClearCacheDialog onCleared={setCleared} onClose={closeConfirmation} />
      ) : null}
    </Card>
  )
}
