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
  /** The persisted backoff for one expiry, if that expiry has been tried before. */
  getAttempt: (key: string) => AutoRefreshAttempt | undefined
  /** Counts one try for each expiry and persists the following backoff in one write. */
  recordAttempts: (keys: readonly string[], now: number) => void
  /** Spends the remaining retry budget for expiries whose failure waiting cannot fix. */
  stopAttempts: (keys: readonly string[]) => void
}
