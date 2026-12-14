import { useTranslation } from 'react-i18next'

import type {
  DiagnosticsFacts,
  RunTarget
} from '@ui/features/install/run/types.ts'
import { diagnosticsText } from '@ui/features/install/run/utils/diagnostics-text.ts'
import { installLine } from '@ui/features/install/run/utils/install-line.ts'
import {
  computerReportName,
  deviceReportOf,
  deviceVersionText
} from '@ui/features/install/run/utils/report-facts.ts'
import { stepLabel } from '@ui/features/install/run/utils/step-label.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import type { ActiveRun, RunFailure } from '@ui/state/active-run/types.ts'

const UNKNOWN = 'unknown'

/**
 * The diagnostics for a failed run, in English whatever the UI language: the step, app, channel and device model
 * by name, each followed by the identifier maintainers search for.
 */
export const useDiagnostics = (
  run: ActiveRun,
  failure: RunFailure,
  target: RunTarget
): { readonly facts: DiagnosticsFacts; readonly text: string } => {
  const { i18n } = useTranslation()
  const en = i18n.getFixedT('en')
  const { appVersion, system, systemDetail } = useUiServices()
  const labelKey = stepLabel(run, failure.stepId)
  const info = target.check?.info
  const step = labelKey
    ? `${en(labelKey as TranslationKey)} (${failure.stepId})`
    : failure.stepId || UNKNOWN
  const deviceReport = deviceReportOf(run)
  let device = UNKNOWN
  if (deviceReport?.kind === 'device')
    device = deviceVersionText(
      deviceReport.productType,
      deviceReport.iosVersion
    )
  else if (info)
    device = deviceVersionText(info.productType, info.productVersion)
  const facts = {
    appVersion,
    computer: computerReportName(system, systemDetail),
    code: failure.error.code,
    step,
    install: installLine(run, en),
    device
  }

  return { facts, text: diagnosticsText(facts) }
}
