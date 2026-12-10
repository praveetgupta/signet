import { ProgressBar, Spinner } from '@heroui/react'
import { useTranslation } from 'react-i18next'

import { usePlanDownload } from '@ui/hooks/queries/use-plan-download.ts'
import { useFormat } from '@ui/hooks/use-format.ts'

type CheckingPlanProps = {
  readonly app: string
  readonly downloadKey: string | undefined
}

/** The install plan while its IPA is downloaded and inspected: exact bytes when known, checking afterwards. */
export const CheckingPlan = ({ app, downloadKey }: CheckingPlanProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const download = usePlanDownload(downloadKey)
  const complete = download?.complete === true
  let text = t(
    complete ? 'downloadProgress.checking' : 'install.plan.checking',
    complete ? {} : { app }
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
    <div className="flex flex-col gap-3">
      <div className="text-muted flex items-center gap-2 text-sm">
        <Spinner size="sm" />
        <p>{text}</p>
      </div>
      {percent === undefined ? null : (
        <ProgressBar
          aria-label={t('downloadProgress.label', { name: app })}
          value={percent}
          size="sm"
        >
          <ProgressBar.Track>
            <ProgressBar.Fill />
          </ProgressBar.Track>
        </ProgressBar>
      )}
    </div>
  )
}
