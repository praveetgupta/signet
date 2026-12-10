import type { BackgroundModeHost } from '@ui/services/system/types.ts'

/** A memory-only background host for the browser dev host when `?background=1` is in the URL. */
export const fakeBackgroundModeFromSearch = (
  search: string
): BackgroundModeHost | undefined => {
  if (!new URLSearchParams(search).has('background')) return undefined
  let enabled = false
  let loginEnabled = false

  return {
    isEnabled: async () => enabled,
    setEnabled: async (next) => {
      enabled = next
    },
    loginState: async () => (loginEnabled ? 'on' : 'off'),
    setLoginEnabled: async (next) => {
      loginEnabled = next

      return loginEnabled ? 'on' : 'off'
    }
  }
}
