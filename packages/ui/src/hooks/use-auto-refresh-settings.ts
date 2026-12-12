import { useContext, useSyncExternalStore } from 'react'

import { AutoRefreshContext } from '@ui/state/auto-refresh/auto-refresh-context.ts'

/** The automatic-refresh settings, how to change them, and the persisted retry state. */
export const useAutoRefreshSettings = () => {
  const store = useContext(AutoRefreshContext)

  if (!store)
    throw new Error('useAutoRefreshSettings must be used inside <App>')

  return {
    settings: useSyncExternalStore(store.subscribe, store.getState),
    set: store.set,
    getAttempt: store.getAttempt,
    recordAttempts: store.recordAttempts,
    stopAttempts: store.stopAttempts
  }
}
