import { ISSUES_URL } from '@ui/features/install/recovery/constants.ts'
import type { DiagnosticsFacts } from '@ui/features/install/run/types.ts'

const MAX_URL_DIAGNOSTICS_CHARS = 2_000
const TRUNCATED =
  '\n…truncated; use Copy diagnostics in Signet for the complete text.'

const diagnosticsForUrl = (diagnostics: string): string => {
  if (diagnostics.length <= MAX_URL_DIAGNOSTICS_CHARS) return diagnostics

  return `${[...diagnostics].slice(0, MAX_URL_DIAGNOSTICS_CHARS - TRUNCATED.length).join('')}${TRUNCATED}`
}

/**
 * A structured GitHub bug report with the facts Signet already knows filled in. GitHub shows it for review;
 * nothing is posted until the user submits it. In English, since it is for maintainers.
 */
export const issueUrl = ({
  facts,
  platform,
  diagnostics
}: {
  readonly facts: DiagnosticsFacts
  readonly platform: string
  readonly diagnostics: string
}): string => {
  const query = new URLSearchParams()
  query.set('template', 'bug.yml')
  query.set('title', `Install failed: ${facts.code}`)
  query.set('what', `Signet failed with error code \`${facts.code}\`.`)
  query.set('version', facts.appVersion)
  query.set('platform', platform)
  if (facts.device !== 'unknown') query.set('device', facts.device)
  query.set('logs', diagnosticsForUrl(diagnostics))

  return `${ISSUES_URL}/new?${query.toString()}`
}
