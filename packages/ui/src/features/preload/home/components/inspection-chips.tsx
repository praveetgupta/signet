import { ProgressBar, Spinner } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { RowChip } from '@ui/features/preload/home/components/row-chip.tsx'
import { usePlanDownload } from '@ui/features/preload/home/hooks/use-plan-download.ts'
import type { InspectionChipsProps } from '@ui/features/preload/home/types.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'
import { useFormat } from '@ui/hooks/use-format.ts'

/** The checking/downloading state, with exact bytes and a bar once the inspection download reports them. */
export const InspectionChips = ({ row, customized }: InspectionChipsProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const { status, item } = row
  const download = usePlanDownload(row.downloadKey)
  const name = customizationOf(item.source)?.displayName ?? item.label
  let text = t(
    status === 'downloading'
      ? 'preload.row.downloading'
      : 'preload.row.checking'
  )
  if (download?.total)
    text = t('preload.row.downloadBytes', {
      received: fileSize(download.received),
      total: fileSize(download.total)
    })
  else if (download)
    text = t('preload.row.downloadBytesUnknown', {
      received: fileSize(download.received)
    })
  let percent: number | undefined
  if (download?.total)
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
            aria-label={t('preload.row.downloadingApp', { name })}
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
