type DetailFactProps = {
  label: string
  value: string
  note?: string | undefined
  className?: string
}

/** One fact about an app in its details: a label, the value, and an optional line under it. */
export const DetailFact = ({
  label,
  value,
  note,
  className = ''
}: DetailFactProps) => (
  <div className={`flex flex-col gap-1 ${className}`}>
    <dt className="text-muted text-xs">{label}</dt>
    <dd className="m-0 break-words">
      {value}
      {note ? (
        <span className="mt-1 block text-muted text-xs">{note}</span>
      ) : null}
    </dd>
  </div>
)
