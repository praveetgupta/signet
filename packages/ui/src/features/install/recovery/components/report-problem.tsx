import { Button } from '@heroui/react'
import { Bug } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { issueUrl } from '@ui/features/install/recovery/utils/issue-url.ts'
import type { DiagnosticsFacts } from '@ui/features/install/run/types.ts'
import { systemReportName } from '@ui/features/install/run/utils/report-facts.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

type ReportProblemProps = {
  facts: DiagnosticsFacts
  diagnostics: string
}

/**
 * Opens a structured GitHub bug report in the browser with the redacted diagnostics filled in. GitHub shows it for
 * review; nothing is posted until the user submits it there.
 */
export const ReportProblem = ({ facts, diagnostics }: ReportProblemProps) => {
  const { t } = useTranslation()
  const { links, system } = useUiServices()
  const onReport = () =>
    links.open(
      issueUrl({
        facts,
        platform: systemReportName(system),
        diagnostics
      })
    )

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="tertiary" onPress={onReport}>
        <Bug aria-hidden="true" className="size-4" />
        {t('recovery.report-issue')}
      </Button>
      <span className="text-muted text-xs">{t('recovery.reportHint')}</span>
    </div>
  )
}
