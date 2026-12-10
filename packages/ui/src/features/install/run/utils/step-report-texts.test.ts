import { describe, expect, it } from 'vitest'

import type { ReportWords } from '@ui/features/install/run/types.ts'
import { stepReportTexts } from '@ui/features/install/run/utils/step-report-texts.ts'

const words = {
  t: ((key: string) => key) as ReportWords['t'],
  fileSize: () => '10 MB',
  list: (items: readonly string[]) => items.join(', '),
  appName: 'App'
}

describe('stepReportTexts.download', () => {
  it('does not claim checksum verification for a direct link without one', () => {
    expect(
      stepReportTexts.download(
        { kind: 'download', bytes: 10, cached: false, verified: false },
        words
      )
    ).toBe('install.run.report.downloadUnverified')
    expect(
      stepReportTexts.download(
        { kind: 'download', bytes: 10, cached: true, verified: false },
        words
      )
    ).toBe('install.run.report.downloadCached')
  })
})
