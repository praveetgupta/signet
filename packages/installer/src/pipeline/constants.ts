import { ErrorCode } from '@signet/kernel'

/** Errors worth retrying for an idempotent step: the network, rate limits, busy services, dropped devices.
 * Catalog downloads retry inside the catalog itself, where complete/incomplete bytes and checksums can be told apart. */
export const TRANSIENT: ReadonlySet<string> = new Set([
  ErrorCode.Offline,
  ErrorCode.RateLimited,
  ErrorCode.AppleServiceUnavailable,
  ErrorCode.DeviceDisconnected,
  ErrorCode.DeviceTimeout,
  ErrorCode.AnisetteUnavailable
])

/** Attempts for an idempotent step when the caller doesn't say. */
export const DEFAULT_ATTEMPTS = 3
