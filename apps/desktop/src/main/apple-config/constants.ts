import { REMOTE_APPLE_CONFIG_MAX_BYTES } from '@signet/apple'

/** The signed configuration published atomically with the website. */
export const APPLE_CONFIG_URL =
  'https://praveetgupta.github.io/signet/apple/config.json'
export const APPLE_CONFIG_BUNDLE_URL = `${APPLE_CONFIG_URL}.sigstore.json`

/** The only GitHub Actions identity allowed to sign it: this repository's Pages workflow on main. */
export const APPLE_CONFIG_WORKFLOW =
  'https://github.com/praveetgupta/signet/.github/workflows/pages.yml@refs/heads/main'

/** A fresh cache makes startup offline-first; a stale one gets only a small foreground budget. */
export const APPLE_CONFIG_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000
export const APPLE_CONFIG_STARTUP_BUDGET_MS = 2500
/** Running copies re-check the small signed file hourly so an emergency correction need not wait for a restart. */
export const APPLE_CONFIG_REFRESH_INTERVAL_MS = 60 * 60 * 1000
export const APPLE_CONFIG_FETCH_TIMEOUT_MS = 10_000
export const APPLE_CONFIG_CACHE_MAX_BYTES =
  REMOTE_APPLE_CONFIG_MAX_BYTES + 128 * 1024
