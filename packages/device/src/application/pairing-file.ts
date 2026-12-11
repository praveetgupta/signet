// The pairing file on-device tools (SideStore, StikDebug, …) use to reach lockdownd: where it goes and placing it.
// On iOS 17.4 and later SideStore also gets its remote pairing, in a file of its own; failing to make that one
// leaves the classic pairing in place (SideStore works with it alone).
import { writeAppFile } from '@device/application/app-files.ts'
import { installedBundleIds } from '@device/application/apps.ts'
import type { DeviceContext } from '@device/application/context.ts'
import {
  ensureRemotePairingWithin,
  isSilentDevice
} from '@device/application/remote-pairing.ts'
import type {
  AppFileTarget,
  DeviceSession,
  PairingTarget,
  PlacedPairing,
  PlacePairingOptions
} from '@device/application/types.ts'
import { LOCKDOWN_WIFI_ADDRESS_KEY } from '@device/domain/constants.ts'
import { parseVersion } from '@device/domain/device.ts'
import { pairingFile } from '@device/domain/pairing/pair-record.ts'
import type { PairRecord } from '@device/domain/pairing/types.ts'
import {
  findPairingApps,
  remotePairingTargets,
  supportsRemotePairing
} from '@device/domain/pairing-apps.ts'
import { remotePairingFile } from '@device/domain/remote-pairing/record.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

/**
 * Quick pairing-file reads and writes should answer in moments, but a locked or overloaded device can stay silent
 * forever. Bound each one so an install fails (or retries) instead of spinning at "Place pairing file". The timer
 * is real time, not `deps.sleep`: tests intentionally make that sleep instant. `signal` only stops waiting; the
 * in-flight device operation belongs to its connection and is closed with the session.
 */
const within = <T>(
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

/** Pairing-file locations of the known pairing apps installed on the device (sideloaded copies only from `teamIds`). */
export const pairingTargets = async (
  ctx: DeviceContext,
  session: DeviceSession,
  teamIds: Iterable<string>
): Promise<PairingTarget[]> =>
  findPairingApps(await installedBundleIds(ctx, session), { teamIds }).flatMap(
    ({ app, bundleId }) =>
      app.files.map((path) => ({ bundleId, path, appName: app.name }))
  )

/** The session's pair record with its Wi-Fi MAC address, read from the device when the record lacks it. */
const withWifiMacAddress = async (
  session: DeviceSession
): Promise<PairRecord> => {
  const { pairRecord } = session
  // A device paired by code (Apple TV, Vision Pro) has no classic pairing to write.
  if (!pairRecord)
    throw new SignetError(ErrorCode.DeviceNotPaired, {
      message: 'this device has no classic pairing to write'
    })
  if (pairRecord.wifiMacAddress) return pairRecord
  const wifiMacAddress = await session.getValue(LOCKDOWN_WIFI_ADDRESS_KEY)

  return typeof wifiMacAddress === 'string'
    ? { ...pairRecord, wifiMacAddress }
    : pairRecord
}

/** The remote pairing written to `targets`, or undefined when there are none, the iOS is older, or it failed. */
const placeRemotePairing = async (
  ctx: DeviceContext,
  session: DeviceSession,
  targets: readonly AppFileTarget[],
  options: PlacePairingOptions
): Promise<Omit<PlacedPairing, 'classic'>> => {
  if (targets.length === 0 || options.remotePairing === false)
    return { remote: [] }
  if (isSilentDevice(ctx, session.device.udid)) {
    ctx.deps.logger.warn(
      'remote pairing not placed: the device does not answer that service'
    )
    return { remote: [] }
  }
  try {
    // Inside the try: a device that resets the connection here must not fail an install whose files are placed.
    const { productVersion } = await within(
      ctx,
      session.info(),
      'reading the device version',
      options.signal
    )
    if (!supportsRemotePairing(parseVersion(productVersion ?? '0')))
      return { remote: [] }
    const made = await ensureRemotePairingWithin(
      ctx,
      session,
      compact({
        onAwaitingConsent: options.onAwaitingConsent,
        forceNew: options.newRemotePairing,
        signal: options.signal
      })
    )
    if (!made) {
      ctx.deps.logger.warn(
        'remote pairing not placed: the device did not answer; SideStore keeps the classic pairing'
      )
      return { remote: [] }
    }
    const { record, how } = made
    const data = remotePairingFile(record)
    for (const target of targets)
      await within(
        ctx,
        writeAppFile(ctx, session, target, data),
        'writing the remote pairing file',
        options.signal
      )

    return { remote: targets, remoteHow: how }
  } catch (error) {
    // Remote pairing is optional, cancellation is not: never swallow the user's Cancel as a successful install.
    if (
      options.signal?.aborted ||
      (error instanceof SignetError && error.code === ErrorCode.Aborted)
    )
      throw error
    ctx.deps.logger.warn(
      'remote pairing not placed; SideStore keeps the classic pairing',
      { error }
    )
    return { remote: [] }
  }
}

/** This host's pairing file for the device (pair record, Wi-Fi MAC address and UDID), as on-device tools read it. */
export const pairingFileData = async (
  session: DeviceSession
): Promise<Uint8Array> =>
  pairingFile(await withWifiMacAddress(session), session.device.udid)

/**
 * Places this host's pairing file (pair record + UDID) at each target, verifying every write, and on iOS 17.4 and
 * later SideStore's remote pairing next to it.
 */
export const placePairingFile = async (
  ctx: DeviceContext,
  session: DeviceSession,
  targets: readonly AppFileTarget[],
  options: PlacePairingOptions = {}
): Promise<PlacedPairing> => {
  if (options.enableWifiDebugging ?? true)
    await within(
      ctx,
      session.enableWifiDebugging(),
      'enabling Wi-Fi debugging',
      options.signal
    )
  const data = await within(
    ctx,
    pairingFileData(session),
    'preparing the pairing file',
    options.signal
  )
  for (const target of targets)
    await within(
      ctx,
      writeAppFile(ctx, session, target, data),
      'writing the pairing file',
      options.signal
    )

  return {
    classic: targets,
    ...(await placeRemotePairing(
      ctx,
      session,
      remotePairingTargets(targets),
      options
    ))
  }
}
