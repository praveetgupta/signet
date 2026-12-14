// A device answer that timed out may still arrive later, and a disconnected one is gone either way. Reusing
// that connection would pair a late answer with the next request, so a retry must open a fresh session instead.
import type { FlowRuntime } from '@installer/application/runtime.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

/** Drops the run's device connection when `error` leaves its state unknowable; other errors leave it as it is. */
export const resetDeviceAfterConnectionFailure = async (
  runtime: FlowRuntime,
  error: unknown
): Promise<void> => {
  if (
    error instanceof SignetError &&
    (error.code === ErrorCode.DeviceTimeout ||
      error.code === ErrorCode.DeviceDisconnected ||
      error.code === ErrorCode.RemotePairingUnavailable)
  )
    await runtime.resetDevice()
}
