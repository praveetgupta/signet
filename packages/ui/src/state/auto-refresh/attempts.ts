import { sha256 } from '@noble/hashes/sha2.js'

import { toHex, utf8Encode } from '@signet/kernel'
import {
  AUTO_REFRESH_MAX_ATTEMPTS,
  AUTO_REFRESH_RETRY_DELAYS_MS
} from '@ui/state/auto-refresh/constants.ts'
import type { AutoRefreshAttempt } from '@ui/state/auto-refresh/types.ts'

/**
 * One app is tracked together with its current expiry: a successful refresh naturally gets a clean slate. The key
 * is a digest because it is persisted and can otherwise expose the device, Apple ID and bundle identity together.
 */
export const autoRefreshAttemptKey = (
  scope: string,
  bundleId: string,
  expiresAt: Date | undefined
): string =>
  toHex(
    sha256(
      utf8Encode(
        `signet:auto-refresh:v1:${scope.length}:${scope}:${bundleId.length}:${bundleId}:${expiresAt?.getTime()}`
      )
    )
  )

/** Whether this expiry may be tried now: never tried, or its bounded backoff has passed. */
export const canAutoRefreshAttempt = (
  attempt: AutoRefreshAttempt | undefined,
  now: number
): boolean =>
  attempt === undefined ||
  (attempt.count < AUTO_REFRESH_MAX_ATTEMPTS && now >= attempt.nextAt)

/** Whether the try about to start is this expiry's last bounded try. */
export const isFinalAutoRefreshAttempt = (
  attempt: AutoRefreshAttempt | undefined
): boolean => (attempt?.count ?? 0) + 1 >= AUTO_REFRESH_MAX_ATTEMPTS

/** Count one try and put the next one behind the backoff for that try. */
export const recordAutoRefreshAttempt = (
  attempt: AutoRefreshAttempt | undefined,
  now: number
): AutoRefreshAttempt => {
  const count = (attempt?.count ?? 0) + 1
  const delay = AUTO_REFRESH_RETRY_DELAYS_MS[count - 1]

  return {
    count,
    nextAt: delay === undefined ? Number.POSITIVE_INFINITY : now + delay
  }
}

/** The next future retry for one expiry, or nothing while it is due now/after its last try. */
export const nextAutoRefreshRetryAt = (
  attempt: AutoRefreshAttempt | undefined,
  now: number
): number | undefined =>
  attempt !== undefined &&
  attempt.count < AUTO_REFRESH_MAX_ATTEMPTS &&
  attempt.nextAt > now
    ? attempt.nextAt
    : undefined

/** Spending the retry budget without another try: deterministic failures wait for the expiry to change. */
export const stopAutoRefreshRetry = (): AutoRefreshAttempt => ({
  count: AUTO_REFRESH_MAX_ATTEMPTS,
  nextAt: Number.POSITIVE_INFINITY
})
