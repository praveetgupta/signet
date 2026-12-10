import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { FixLink } from '@ui/features/install/recovery/components/fix-link.tsx'
import type { Fix } from '@ui/features/install/recovery/types.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

type FixGuidanceProps = {
  fix: Fix
  /** A line that depends on this failure (when the next App ID frees). */
  note?: ReactNode
}

/** What to do for a fix: a sentence, steps, and a recovery page to open, as the fix has them. */
export const FixGuidance = ({ fix, note }: FixGuidanceProps) => {
  const { t } = useTranslation()
  const { system } = useUiServices()
  const showLink =
    fix.link !== undefined &&
    (fix.linkSystems === undefined || fix.linkSystems.includes(system))
  const howKey = fix.howKeys?.[system] ?? fix.howKey

  return (
    <>
      {howKey ? <p className="text-muted text-sm">{t(howKey)}</p> : null}
      {fix.stepKeys ? (
        <ol className="list-decimal ps-5 text-muted text-sm">
          {fix.stepKeys.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ol>
      ) : null}
      {note ? <p className="text-sm">{note}</p> : null}
      {showLink && fix.link ? <FixLink url={fix.link} /> : null}
    </>
  )
}
