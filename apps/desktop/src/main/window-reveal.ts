import type { WindowRevealDeps } from '@desktop/main/types.ts'

/** Shows and focuses the existing window, restoring it first when minimized, or opens one when none exists. */
export const revealWindow = ({
  openWindow,
  allWindows
}: WindowRevealDeps): void => {
  const window = allWindows()[0]
  if (!window) {
    openWindow()
    return
  }
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}
