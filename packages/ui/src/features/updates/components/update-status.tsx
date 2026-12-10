import { useTranslation } from 'react-i18next'

import type { UpdateState } from '@signet/rpc'
import { PERCENT } from '@ui/features/updates/constants.ts'
import { useFormat } from '@ui/hooks/use-format.ts'

type UpdateStatusProps = {
  state: UpdateState
}

/** One concise line for where updating Signet is, for Settings. */
export const UpdateStatus = ({ state }: UpdateStatusProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()

  let text = t('settings.updates.upToDate')
  if (state.phase === 'idle' && state.nativeBuild)
    text = t('updates.nativeBuild.title')
  if (state.phase === 'checking') text = t('updates.checking.title')
  if (state.phase === 'downloading') {
    const percent =
      state.total > 0
        ? Math.round((state.transferred / state.total) * PERCENT)
        : 0
    const done =
      state.total > 0
        ? t('install.run.detail.bytes', {
            received: fileSize(state.transferred),
            total: fileSize(state.total)
          })
        : t('updates.downloading.starting')
    const pace = t('updates.downloading.percent', {
      fraction: percent / PERCENT
    })
    text = `${t('updates.downloading.title')} · ${done} · ${pace}`
  }
  if (state.phase === 'installing')
    text = t('updates.installing.title', { version: state.version })
  if (state.phase === 'failed') text = t('updates.failed.title')
  if (state.phase === 'manual')
    text = t('updates.manual.title', { version: state.version })

  return (
    <span role="status" className="text-muted text-sm">
      {text}
    </span>
  )
}
