import type { ReactNode } from 'react'

type StickyActionsProps = {
  readonly children: ReactNode
}

/**
 * A primary action row that stays at the bottom edge when a page is taller than a small window. The translucent
 * background keeps scrolling content legible underneath it.
 */
export const StickyActions = ({ children }: StickyActionsProps) => (
  <div className="sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center gap-3 bg-background/85 px-2 pt-3 pb-1 short:pt-2 backdrop-blur-xl">
    {children}
  </div>
)
