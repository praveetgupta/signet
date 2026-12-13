// The pairing file on-device tools (SideStore, StikDebug, …) use to reach lockdownd: where it goes and placing it.
// On iOS 17.4 and later SideStore also gets its remote pairing, in a file of its own; failing to make that one
// leaves the classic pairing in place (SideStore works with it alone).
import { writeAppFile } from '@device/application/app-files.ts'
import { installedBundleIds } from '@device/application/apps.ts'
import type { DeviceContext } from '@device/application/context.ts'
import { withinQuickOperation } from '@device/application/quick-operation.ts'
import {
  ensureRemotePairingWithin,
  isSilentDevice
} from '@device/application/remote-pairing.ts'
import type {
  AppFileTarget,
  DeviceSession,
  PairingFileTarget,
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
  pairingWriteTargets,
  remotePairingTargets,
  supportsRemotePairing
} from '@device/domain/pairing-apps.ts'
import { remotePairingFile } from '@device/domain/remote-pairing/record.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

/** Pairing-file locations of the known pairing apps installed on the device (sideloaded copies only from `teamIds`). */
export const pairingTargets = async (
  ctx: DeviceContext,
  session: DeviceSession,
  teamIds: Iterable<string>
): Promise<PairingTarget[]> =>
  findPairingApps(await installedBundleIds(ctx, session), { teamIds }).flatMap(
    ({ app, bundleId }) =>
      pairingWriteTargets(app, bundleId).map((target) => ({
        ...target,
        appName: app.name
      }))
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
    const { productVersion } = await withinQuickOperation(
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
        'remote pairing not placed: the device did not answer'
      )
      return { remote: [] }
    }
    const { record, how } = made
    const data = remotePairingFile(record)
    for (const target of targets)
      await writeAppFile(ctx, session, target, data, options.signal)

    return { remote: targets, remoteHow: how }
  } catch (error) {
    // Remote pairing is optional, cancellation is not: never swallow the user's Cancel as a successful install.
    if (
      options.signal?.aborted ||
      (error instanceof SignetError && error.code === ErrorCode.Aborted)
    )
      throw error
    ctx.deps.logger.warn('remote pairing not placed', { error })
    return { remote: [] }
  }
}

/** This host's pairing file for the device (pair record, Wi-Fi MAC address and UDID), as on-device tools read it. */
export const pairingFileData = async (
  session: DeviceSession
): Promise<Uint8Array> =>
  pairingFile(await withWifiMacAddress(session), session.device.udid)

const locationOf = ({
  bundleId,
  path,
  mode
}: PairingFileTarget): AppFileTarget => compact({ bundleId, path, mode })

const uniqueTargets = (
  targets: readonly AppFileTarget[]
): readonly AppFileTarget[] => [
  ...new Map(
    targets.map((target) => [`${target.bundleId}\0${target.path}`, target])
  ).values()
]

/**
 * Places this host's classic pairing file (pair record + UDID) at each classic target, verifying every write, and
 * on iOS 17.4 and later the remote pairing beside it. A target marked `format: "remote"` receives only the remote
 * pairing: remote-only apps must never get a file in the other format.
 */
export const placePairingFile = async (
  ctx: DeviceContext,
  session: DeviceSession,
  targets: readonly PairingFileTarget[],
  options: PlacePairingOptions = {}
): Promise<PlacedPairing> => {
  const classicTargets = targets
    .filter((target) => target.format !== 'remote')
    .map(locationOf)
  const directRemoteTargets = targets
    .filter((target) => target.format === 'remote')
    .map(locationOf)

  if (classicTargets.length > 0) {
    if (options.enableWifiDebugging ?? true)
      await withinQuickOperation(
        ctx,
        session.enableWifiDebugging(),
        'enabling Wi-Fi debugging',
        options.signal
      )
    const data = await withinQuickOperation(
      ctx,
      pairingFileData(session),
      'preparing the pairing file',
      options.signal
    )
    for (const target of classicTargets)
      await writeAppFile(ctx, session, target, data, options.signal)
  }

  return {
    classic: classicTargets,
    ...(await placeRemotePairing(
      ctx,
      session,
      uniqueTargets([
        ...directRemoteTargets,
        ...remotePairingTargets(classicTargets)
      ]),
      directRemoteTargets.length > 0
        ? { ...options, remotePairing: true }
        : options
    ))
  }
}
