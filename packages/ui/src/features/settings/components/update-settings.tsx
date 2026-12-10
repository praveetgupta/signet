import { Button, Card } from '@heroui/react'
import { useCallback, useId } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingRow } from '@ui/features/settings/components/setting-row.tsx'
import { UpdateStatus } from '@ui/features/updates/components/update-status.tsx'
import { useUpdateState } from '@ui/features/updates/hooks/use-update-state.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

/** Signet's own update state, with an explicit safe check from a settled state. */
export const UpdateSettings = () => {
  const { t } = useTranslation()
  const { links, updates } = useUiServices()
  const state = useUpdateState()
  const titleId = useId()
  const canCheck =
    state.phase === 'idle' ||
    state.phase === 'failed' ||
    state.phase === 'manual'
  const check = () => updates.retry()
  let actionUrl: string | undefined
  let actionLabel: string | undefined
  if (state.phase === 'failed') {
    actionUrl = state.url
    actionLabel = t('updates.failed.releasePage')
  } else if (state.phase === 'manual') {
    actionUrl = state.url
    actionLabel = t('updates.manual.download', { version: state.version })
  } else if (state.phase === 'idle' && state.nativeBuild) {
    actionUrl = state.nativeBuild.url
    actionLabel = t('updates.nativeBuild.download')
  }
  const openAction = useCallback(() => {
    if (actionUrl) links.open(actionUrl)
  }, [links, actionUrl])

  return (
    <Card>
      <Card.Content className="flex flex-col gap-2">
        <h2 className="font-semibold text-lg">{t('updates.screen.label')}</h2>
        <div className="flex flex-col">
          <SettingRow
            titleId={titleId}
            title={t('settings.updates.title')}
            hint={t('settings.updates.hint')}
          >
            <div className="flex min-w-0 flex-col items-end gap-1.5">
              <UpdateStatus state={state} />
              <div className="flex flex-wrap justify-end gap-2">
                {actionUrl && actionLabel ? (
                  <Button size="sm" variant="ghost" onPress={openAction}>
                    {actionLabel}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  aria-describedby={titleId}
                  isDisabled={!canCheck}
                  isPending={state.phase === 'checking'}
                  onPress={check}
                >
                  {t('settings.updates.check')}
                </Button>
              </div>
            </div>
          </SettingRow>
        </div>
      </Card.Content>
    </Card>
  )
}
