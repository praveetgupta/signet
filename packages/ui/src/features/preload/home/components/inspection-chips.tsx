import { ProgressBar, Spinner } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { RowChip } from '@ui/features/preload/home/components/row-chip.tsx'
import type { InspectionChipsProps } from '@ui/features/preload/home/types.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'
import { usePlanDownload } from '@ui/hooks/queries/use-plan-download.ts'
import { useFormat } from '@ui/hooks/use-format.ts'

/** The checking/downloading state, with exact bytes and a bar once the inspection download reports them. */
export const InspectionChips = ({ row, customized }: InspectionChipsProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const { status, item } = row
  const download = usePlanDownload(row.downloadKey)
  const name = customizationOf(item.source)?.displayName ?? item.label
  const complete = download?.complete === true
  let text = t(
    complete || status !== 'downloading'
      ? 'downloadProgress.checking'
      : 'preload.row.downloading'
  )
  if (download && !complete)
    text = download.total
      ? t('downloadProgress.bytes', {
          received: fileSize(download.received),
          total: fileSize(download.total)
        })
      : t('downloadProgress.bytesUnknown', {
          received: fileSize(download.received)
        })
  let percent: number | undefined
  if (!complete && download?.total)
    percent = Math.min(100, (download.received / download.total) * 100)

  return (
    <>
      {customized}
      <RowChip>
        <Spinner size="sm" />
        {text}
      </RowChip>
      {percent === undefined ? null : (
        <div className="basis-full pt-1">
          <ProgressBar
            aria-label={t('downloadProgress.label', { name })}
            value={percent}
            size="sm"
          >
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
        </div>
      )}
    </>
  )
}
