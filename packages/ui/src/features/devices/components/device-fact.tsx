type DeviceFactProps = {
  label: string
  children: string
  className?: string
  /** Wrap a translated value instead of truncating it. */
  wrap?: boolean
}

/** A label over its value, in the card's facts grid. */
export const DeviceFact = ({
  label,
  children,
  className = '',
  wrap = false
}: DeviceFactProps) => (
  <div className={`flex min-w-0 flex-col ${className}`}>
    <dt className="text-muted text-xs">{label}</dt>
    <dd
      className={`${wrap ? 'break-words' : 'truncate'} text-sm`}
      title={children}
    >
      {children}
    </dd>
  </div>
)
