/** Refreshing apps by themselves: on or off, and how many days before an app expires. */
export type AutoRefreshSettings = {
  readonly isOn: boolean
  readonly daysBefore: number
}

/** How often one app has already been tried for its current expiry, and when the next try is allowed. */
export type AutoRefreshAttempt = {
  readonly count: number
  readonly nextAt: number
}

export type AutoRefreshStore = {
  getState: () => AutoRefreshSettings
  subscribe: (listener: () => void) => () => void
  set: (settings: Partial<AutoRefreshSettings>) => void
}
