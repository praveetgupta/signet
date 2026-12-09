import type { ReactNode } from 'react'

type DeviceFactProps = {
  label: string
  children: string
  className?: string
  /** Wrap a translated value instead of truncating it. */
  wrap?: boolean
  /** A small deliberate action beside the value, such as copying a masked identifier. */
  action?: ReactNode
}

/** A label over its value, in the card's facts grid. */
export const DeviceFact = ({
  label,
  children,
  className = '',
  wrap = false,
  action
}: DeviceFactProps) => (
  <div className={`flex min-w-0 flex-col ${className}`}>
    <dt className="text-muted text-xs">{label}</dt>
    <dd className="flex min-w-0 items-center gap-2 text-sm">
      <span
        className={wrap ? 'min-w-0 break-words' : 'min-w-0 truncate'}
        title={children}
      >
        {children}
      </span>
      {action}
    </dd>
  </div>
)
