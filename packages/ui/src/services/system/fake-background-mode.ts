import type { BackgroundModeHost } from '@ui/services/system/types.ts'

/** A memory-only background-mode host for the browser dev host when `?background=1` is in the URL. */
export const fakeBackgroundModeFromSearch = (
  search: string
): BackgroundModeHost | undefined => {
  if (!new URLSearchParams(search).has('background')) return undefined
  let enabled = false

  return {
    isEnabled: async () => enabled,
    setEnabled: async (next) => {
      enabled = next
    }
  }
}
