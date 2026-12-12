import { CAPABILITY_LIST_LIMIT } from '@ui/features/preload/home/utils/capability-facts.ts'

type CapabilityValueListProps = {
  label: string
  values: readonly string[]
}

/** Exact plist values, kept technical rather than paraphrased into a claim Signet cannot verify. */
export const CapabilityValueList = ({
  label,
  values
}: CapabilityValueListProps) => {
  const shown = values.slice(0, CAPABILITY_LIST_LIMIT)
  const more = values.length - shown.length

  return (
    <div className="min-w-0">
      <p className="mb-1 font-medium text-muted text-xs">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((value) => (
          <code
            key={value}
            className="max-w-full break-all rounded-md bg-surface-secondary px-1.5 py-0.5 font-mono text-xs"
          >
            {value}
          </code>
        ))}
        {more > 0 ? (
          <span className="rounded-md bg-surface-secondary px-1.5 py-0.5 text-muted text-xs">
            +{more}
          </span>
        ) : null}
      </div>
    </div>
  )
}
