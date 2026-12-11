import { describe, expect, it } from 'vitest'

import { ErrorCode, SignetError } from '@signet/kernel'
import { canRetryAutomatically } from '@ui/features/apps/utils/automatic-retry.ts'

describe('canRetryAutomatically', () => {
  it('retries network, service and device-availability failures behind backoff', () => {
    for (const code of [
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
      expect(canRetryAutomatically(new SignetError(code))).toBe(true)
  })

  it('retries only download failures the download itself considers resumable', () => {
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.DownloadFailed, { data: { status: 503 } })
      )
    ).toBe(true)
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.DownloadFailed, {
          data: { received: 20, total: 100 }
        })
      )
    ).toBe(true)
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.DownloadFailed, { data: { status: 404 } })
      )
    ).toBe(false)
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.DownloadFailed, {
          data: { reason: 'exceeds-limit' }
        })
      )
    ).toBe(false)
  })

  it('looks through step and unexpected wrappers like installer diagnosis', () => {
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.StepFailed, {
          cause: new SignetError(ErrorCode.Offline)
        })
      )
    ).toBe(true)
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.Unexpected, {
          cause: new SignetError(ErrorCode.StepFailed, {
            cause: new SignetError(ErrorCode.RateLimited)
          })
        })
      )
    ).toBe(true)
    expect(
      canRetryAutomatically(
        new SignetError(ErrorCode.StepFailed, {
          cause: new SignetError(ErrorCode.DeviceLocked)
        })
      )
    ).toBe(false)
  })

  it('does not retry user-action, quota, compatibility, integrity or unknown failures silently', () => {
    for (const code of [
      ErrorCode.DeviceLocked,
      ErrorCode.DeviceNotPaired,
      ErrorCode.UsbmuxdUnavailable,
      ErrorCode.ServiceUnavailable,
      ErrorCode.DeveloperModeOff,
      ErrorCode.PasscodeRequired,
      ErrorCode.LocalNetworkDenied,
      ErrorCode.InvalidCredentials,
      ErrorCode.AccountLocked,
      ErrorCode.SessionExpired,
      ErrorCode.AppIdQuotaExceeded,
      ErrorCode.CertificateLimit,
      ErrorCode.FreeAppLimit,
      ErrorCode.DeviceLimit,
      ErrorCode.UnsupportedIos,
      ErrorCode.UnsupportedDevice,
      ErrorCode.EncryptedBinary,
      ErrorCode.InvalidBundle,
      ErrorCode.InvalidProfile,
      ErrorCode.ProfileMismatch,
      ErrorCode.ChecksumMismatch,
      ErrorCode.ChecksumMissing,
      ErrorCode.ReleaseSourceGone,
      ErrorCode.KeptIpaMissing,
      ErrorCode.WrongApp,
      ErrorCode.VersionUnavailable,
      ErrorCode.Aborted,
      ErrorCode.StepFailed,
      ErrorCode.Unexpected
    ])
      expect(canRetryAutomatically(new SignetError(code))).toBe(false)
    expect(canRetryAutomatically(new Error('offline'))).toBe(false)
  })
})
