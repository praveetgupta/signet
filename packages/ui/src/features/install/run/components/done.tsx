import { Button } from '@heroui/react'
import { useNavigate } from '@tanstack/react-router'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { AUTOMATIC_REFRESH_SECTION_ID } from '@ui/features/apps/constants.ts'
import { OutcomeBox } from '@ui/features/install/run/components/outcome-box.tsx'
import {
  doneOpenKeyOf,
  doneTitleKeyOf
} from '@ui/features/install/run/constants.ts'
import type { RunTarget } from '@ui/features/install/run/types.ts'
import { validationReportUrl } from '@ui/features/install/run/utils/validation-report-url.ts'
import { OfferSourcesToSideStore } from '@ui/features/preload/sidestore/components/offer-sources-to-sidestore.tsx'
import { usePreloadList } from '@ui/hooks/use-preload-list.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

type DoneProps = { target: RunTarget }

/** A finished run: what to do on the device before the app (or apps) open; after SideStore, your sources for it. */
export const Done = ({ target }: DoneProps) => {
  const { t } = useTranslation()
  const { run, dismiss } = useRun()
  const preload = usePreloadList()
  const { appVersion, links, system, systemDetail } = useUiServices()
  const navigate = useNavigate()
  // The apps are installed: the Preload page starts again with an empty list.
  const onDone = () => {
    if (target.kind === 'apps') preload.clear()
    dismiss()
  }
  const onAutomaticRefresh = () => {
    if (target.kind === 'apps') preload.clear()
    dismiss()
    navigate({ to: '/apps', hash: AUTOMATIC_REFRESH_SECTION_ID })
  }
  const offersAutomatic =
    target.kind === 'apps' &&
    run?.kind === 'apps' &&
    run.apps.some((app) => app.save !== true)
  const onValidation = useCallback(() => {
    if (run)
      links.open(
        validationReportUrl({ run, target, appVersion, system, systemDetail })
      )
  }, [appVersion, links, run, system, systemDetail, target])

  return (
    <OutcomeBox
      tone="success"
      title={t(doneTitleKeyOf(target), {
        app: target.app,
        count: target.count,
        device: target.deviceName
      })}
      actions={
        <>
          <Button onPress={onDone}>{t('install.done.done')}</Button>
          {offersAutomatic ? (
            <Button variant="secondary" onPress={onAutomaticRefresh}>
              {t('install.done.manageAutomatic')}
            </Button>
          ) : null}
          {target.saveMode === 'all' ? null : (
            <Button variant="ghost" onPress={onValidation}>
              {t('install.done.validation')}
            </Button>
          )}
        </>
      }
    >
      <ol className="list-decimal ps-5">
        {target.saveMode === 'all' ? null : (
          <li>{t('install.done.trust', { appleId: target.appleId })}</li>
        )}
        <li>{t(doneOpenKeyOf(target), { count: target.count })}</li>
      </ol>
      {target.kind === 'sidestore' ? <OfferSourcesToSideStore /> : null}
    </OutcomeBox>
  )
}
