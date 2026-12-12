import type { ReactNode } from 'react'

type CapabilitySectionProps = {
  title: string
  children: ReactNode
}

/** One labelled group of facts in an app's declared-access dialog. */
export const CapabilitySection = ({
  title,
  children
}: CapabilitySectionProps) => (
  <section className="flex min-w-0 flex-col gap-2">
    <h3 className="font-semibold text-sm">{title}</h3>
    {children}
  </section>
)
