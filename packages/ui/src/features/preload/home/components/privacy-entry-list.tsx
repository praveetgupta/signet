import { CAPABILITY_LIST_LIMIT } from '@ui/features/preload/home/utils/capability-facts.ts'

type PrivacyEntryListProps = {
  label: string
  entries: readonly {
    type: string
    badges: readonly { text: string; warning?: boolean }[]
    detailsLabel: string
    details: readonly string[]
  }[]
}

/** Detailed privacy-manifest entries, keeping Apple's exact types/reasons visible beside plain-language linkage badges. */
export const PrivacyEntryList = ({ label, entries }: PrivacyEntryListProps) => {
  const shown = entries.slice(0, CAPABILITY_LIST_LIMIT)
  const more = entries.length - shown.length

  return (
    <div className="min-w-0">
      <p className="mb-1 font-medium text-muted text-xs">{label}</p>
      <ul className="flex flex-col gap-2">
        {shown.map((entry) => (
          <li
            key={entry.type}
            className="min-w-0 rounded-xl bg-surface-secondary px-2.5 py-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <code className="max-w-full break-all rounded-md bg-surface px-1.5 py-0.5 font-mono text-xs">
                {entry.type}
              </code>
              {entry.badges.map((badge) => (
                <span
                  key={badge.text}
                  className={
                    badge.warning
                      ? 'rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning-soft-foreground text-xs'
                      : 'rounded-full bg-surface px-2 py-0.5 text-muted text-xs'
                  }
                >
                  {badge.text}
                </span>
              ))}
            </div>
            {entry.details.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className="text-muted text-xs">{entry.detailsLabel}</span>
                {entry.details.slice(0, CAPABILITY_LIST_LIMIT).map((detail) => (
                  <code
                    key={detail}
                    className="max-w-full break-all rounded-md bg-surface px-1.5 py-0.5 font-mono text-muted text-xs"
                  >
                    {detail}
                  </code>
                ))}
                {entry.details.length > CAPABILITY_LIST_LIMIT ? (
                  <span className="rounded-md bg-surface px-1.5 py-0.5 text-muted text-xs">
                    +{entry.details.length - CAPABILITY_LIST_LIMIT}
                  </span>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
        {more > 0 ? (
          <li className="w-fit rounded-md bg-surface-secondary px-1.5 py-0.5 text-muted text-xs">
            +{more}
          </li>
        ) : null}
      </ul>
    </div>
  )
}
