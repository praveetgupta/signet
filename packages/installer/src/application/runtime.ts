// What one run of a flow holds besides its state: the open device and the Apple session. Both are opened on first
// use, so a run resumed from a checkpoint reopens them without repeating the steps that produced them.
import type { InstallerDeps } from '@installer/types.ts'
import type { AppleSession, DeveloperServices } from '@signet/apple'
import type { DeviceHandle } from '@signet/device'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

export type FlowRuntime = {
  readonly deps: InstallerDeps
  /** The device, opened on first use. It is never paired here: an untrusted device fails with `device.not_paired`. */
  device(udid: string): Promise<DeviceHandle>
  /** Developer services for the session the sign-in step produced, or else the account's saved session. */
  developer(accountId: string): Promise<DeveloperServices>
  useSession(session: AppleSession): void
  /** Drops the open device connection after a timeout left its protocol state unknowable; the next use opens fresh. */
  resetDevice(): Promise<void>
  close(): Promise<void>
}

/**
 * The account's session for questions nobody waits on (teams, quota, certificates): the saved session, or a new one
 * from the saved password, but never a second factor, since there's nowhere to type its code. Signing in again
 * with a code is the user's to start.
 */
const savedSession = async (
  deps: InstallerDeps,
  accountId: string,
  signal?: AbortSignal
): Promise<AppleSession> => {
  const resumed = await deps.apple.resume(
    accountId,
    compact({ interactive: false, signal })
  )
  if (resumed.kind === 'signed_in') return resumed.session
  throw new SignetError(ErrorCode.SessionExpired, {
    message: 'sign in again',
    data: { account: accountId, needs: resumed.kind }
  })
}

export const createFlowRuntime = (
  deps: InstallerDeps,
  options: { readonly signal?: AbortSignal } = {}
): FlowRuntime => {
  let device: Promise<DeviceHandle> | undefined
  let session: AppleSession | undefined
  let developer: DeveloperServices | undefined

  const openDevice = (udid: string): Promise<DeviceHandle> => {
    device ??= deps.devices.open(udid, { autoPair: false })
    // A failed open must not stick: the next attempt (an idempotent retry) opens again.
    device.catch(() => {
      device = undefined
    })
    return device
  }

  const closeDevice = async (): Promise<void> => {
    const opened = device
    device = undefined
    await opened?.then((handle) => handle.close()).catch(() => {})
  }

  return {
    deps,
    device: openDevice,
    resetDevice: closeDevice,
    developer: async (accountId) => {
      session ??= await savedSession(deps, accountId, options.signal)
      developer ??= deps.apple.developer(
        session,
        compact({ signal: options.signal })
      )
      return developer
    },
    useSession: (next) => {
      session = next
      developer = undefined
    },
    close: closeDevice
  }
}
