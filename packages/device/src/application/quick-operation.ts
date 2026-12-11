// Quick device answers should come back in moments, but a locked or overloaded device can stay silent forever.

import type { DeviceContext } from '@device/application/context.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

/**
 * Bounds one quick device operation so a caller fails (or retries) instead of spinning. The timer is real time, not
 * `deps.sleep`: tests intentionally make that sleep instant. `signal` only stops waiting; the in-flight operation
 * belongs to its connection and is closed with the session.
 */
export const withinQuickOperation = <T>(
  ctx: DeviceContext,
  work: Promise<T>,
  operation: string,
  signal: AbortSignal | undefined
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    let settled = false
    const abort = () =>
      finish(() =>
        reject(new SignetError(ErrorCode.Aborted, { message: 'cancelled' }))
      )
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new SignetError(ErrorCode.DeviceTimeout, {
              message: `the device did not answer while ${operation}`,
              data: { operation }
            })
          )
        ),
      ctx.deps.config.pairingFileOperationTimeoutMs
    )
    const finish = (done: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      done()
    }
    if (signal?.aborted) {
      abort()
      return
    }
    signal?.addEventListener('abort', abort, { once: true })
    work.then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error))
    )
  })
