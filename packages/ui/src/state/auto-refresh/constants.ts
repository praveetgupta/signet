import type { AutoRefreshSettings } from '@ui/state/auto-refresh/types.ts'

/** Where the settings and bounded retry state are kept between launches. */
export const AutoRefreshKey = {
  isOn: 'apps.autoRefresh',
  daysBefore: 'apps.autoRefreshDays',
  attempts: 'apps.autoRefreshAttempts'
} as const

/** On by default, two days before an app expires. */
export const DEFAULT_AUTO_REFRESH: AutoRefreshSettings = {
  isOn: true,
  daysBefore: 2
}

/** The choices for "refresh when an app has … left". */
export const AUTO_REFRESH_DAYS = [1, 2, 3] as const

/** An app whose refresh failed is tried again after six hours, then twelve; the third failure waits for a new expiry. */
export const AUTO_REFRESH_MAX_ATTEMPTS = 3
export const AUTO_REFRESH_RETRY_DELAYS_MS = [
  6 * 60 * 60 * 1000,
  12 * 60 * 60 * 1000
] as const
