import {
  ErrorCode,
  isRetryableDownloadFailure,
  SignetError
} from '@signet/kernel'

/**
 * Long-backoff automatic refresh can only help failures that may go away without the user opening Signet.
 * User action, quotas, compatibility, signing identity, malformed apps and catalog integrity are deliberately absent.
 */
const AUTOMATIC_RETRY_CODES: ReadonlySet<ErrorCode> = new Set([
  ErrorCode.Offline,
  ErrorCode.RateLimited,
  ErrorCode.AppleServiceUnavailable,
  ErrorCode.AnisetteUnavailable,
  ErrorCode.DeviceDisconnected,
  ErrorCode.DeviceNotFound,
  ErrorCode.DeviceTimeout,
  ErrorCode.CatalogUnavailable,
  ErrorCode.GithubRateLimited,
  ErrorCode.AppSourceUnreachable
])

/** Errors that only wrap the real one, matching installer diagnosis. */
const WRAPPER_CODES: ReadonlySet<ErrorCode> = new Set([
  ErrorCode.StepFailed,
  ErrorCode.Unexpected
])

const MAX_CAUSE_DEPTH = 8

const canRetry = (error: unknown, depth: number): boolean => {
  if (!(error instanceof SignetError)) return false
  if (
    AUTOMATIC_RETRY_CODES.has(error.code) ||
    isRetryableDownloadFailure(error)
  )
    return true
  if (!WRAPPER_CODES.has(error.code) || depth >= MAX_CAUSE_DEPTH) return false

  return error.cause !== undefined && canRetry(error.cause, depth + 1)
}

/** Whether an automatic-refresh failure may resolve behind bounded backoff rather than needing attention now. */
export const canRetryAutomatically = (error: unknown): boolean =>
  canRetry(error, 0)
