import type { ReactNode } from 'react'

type StickyActionsProps = {
  readonly children: ReactNode
}

/**
 * A primary action row that stays at the bottom edge when a page is taller than a small window. Its solid surface
 * and top border make it read as the page's footer rather than as text floating over the content; the content itself
 * remains reachable by scrolling.
 */
export const StickyActions = ({ children }: StickyActionsProps) => (
  <div className="sticky -bottom-6 short:-bottom-4 lg:-bottom-10 z-10 -mx-2 flex flex-wrap items-center gap-3 border-t border-border/70 bg-background px-2 pt-3 pb-1 short:pt-2">
    {children}
  </div>
)
