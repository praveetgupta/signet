// Connections to lockdownd: plain (for pairing) and with a session started (for everything else), through
// usbmuxd or straight to the device on Wi-Fi.
import type { DeviceContext } from '@device/application/context.ts'
import { connectToDevice } from '@device/application/device-link.ts'
import { LOCKDOWN_PORT } from '@device/domain/constants.ts'
import { shortUdid } from '@device/domain/device.ts'
import { tlsCredentials } from '@device/domain/pairing/pair-record.ts'
import type { PairRecord } from '@device/domain/pairing/types.ts'
import type { UsbmuxDevice } from '@device/domain/types.ts'
import { closeOnError } from '@device/infrastructure/closeable.ts'
import { createLockdownClient } from '@device/infrastructure/lockdown/client.ts'
import type { LockdownClient } from '@device/infrastructure/lockdown/types.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

export type LockdownSession = {
  readonly lockdown: LockdownClient
  readonly sessionId: string
}

/** Connects to lockdownd and checks that it answers as lockdownd. */
export const openLockdown = async (
  ctx: DeviceContext,
  device: UsbmuxDevice
): Promise<LockdownClient> => {
  const link = await connectToDevice(ctx, device, LOCKDOWN_PORT)
  const lockdown = createLockdownClient(link, {
    label: ctx.deps.config.label,
    limits: ctx.limits,
    logger: ctx.deps.logger,
    quickAnswerTimeoutMs: ctx.deps.config.controlServiceAnswerTimeoutMs
  })

  return closeOnError(lockdown, async (client) => {
    await client.queryType()
    return client
  })
}

/** Connects to lockdownd and starts a session with `record`, upgrading to TLS when the device asks for it. */
export const openLockdownSession = async (
  ctx: DeviceContext,
  device: UsbmuxDevice,
  record: PairRecord
): Promise<LockdownSession> =>
  closeOnError(await openLockdown(ctx, device), async (lockdown) => {
    const { sessionId, enableSessionSsl } = await lockdown.startSession(
      record.hostId,
      record.systemBuid
    )
    // A device on the network must secure the session: TLS is what pins its certificate, and only the device's own
    // reply says it is wanted, so a forged "no" over Wi-Fi would otherwise leave every later request in the clear.
    if (device.address !== undefined && !enableSessionSsl)
      throw new SignetError(ErrorCode.DeviceProtocolError, {
        message:
          'the device on the network did not secure the session (TLS refused); not continuing in the clear',
        data: { device: shortUdid(device.udid) }
      })
    if (enableSessionSsl) await lockdown.startTls(tlsCredentials(record))
    return { lockdown, sessionId }
  })
