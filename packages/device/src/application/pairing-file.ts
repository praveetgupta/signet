// The pairing file on-device tools (SideStore, StikDebug, Feather, …) use to reach lockdownd: where it goes and
// placing it. Remote-only apps receive only their remote pairing; merged apps receive the classic file before iOS
// 17.4 and the merged classic+remote dictionary on iOS 17.4 and later. A failed remote pairing is never replaced by
// a file in a format the app cannot use; when the target requires it, placement fails honestly instead.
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
  PlacePairingOptions,
  RemotePairingResult
} from '@device/application/types.ts'
import { LOCKDOWN_WIFI_ADDRESS_KEY } from '@device/domain/constants.ts'
import { parseVersion } from '@device/domain/device.ts'
import {
  pairingFile,
  pairRecordToPlist
} from '@device/domain/pairing/pair-record.ts'
import type { PairRecord } from '@device/domain/pairing/types.ts'
import {
  findPairingApps,
  pairingWriteTargets,
  remotePairingTargets,
  supportsRemotePairing
} from '@device/domain/pairing-apps.ts'
import {
  remotePairingFile,
  remotePairingPlist
} from '@device/domain/remote-pairing/record.ts'
import type { RemotePairingRecord } from '@device/domain/remote-pairing/types.ts'
import {
  compact,
  createDict,
  ErrorCode,
  SignetError,
  serializeXmlPlist
} from '@signet/kernel'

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

type RemotePreparation =
  | { readonly kind: 'disabled' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unavailable'; readonly cause?: unknown }
  | {
      readonly kind: 'ready'
      readonly record: RemotePairingRecord
      readonly how: RemotePairingResult['how']
    }

/** The device's remote pairing when it can be written; otherwise why not. Cancellation is never swallowed. */
const prepareRemotePairing = async (
  ctx: DeviceContext,
  session: DeviceSession,
  options: PlacePairingOptions
): Promise<RemotePreparation> => {
  if (options.remotePairing === false) return { kind: 'disabled' }
  try {
    // Inside the try: expected remote-service failures are normalized here, and the caller decides whether a
    // classic fallback makes them optional. Read the version first: an unsupported iOS correctly receives the
    // classic-only merged file even when an earlier remote-service probe stayed silent.
    const { productVersion } = await withinQuickOperation(
      ctx,
      session.info(),
      'reading the device version',
      options.signal
    )
    if (!supportsRemotePairing(parseVersion(productVersion ?? '0')))
      return { kind: 'unsupported' }
    if (isSilentDevice(ctx, session.device.udid)) {
      ctx.deps.logger.warn(
        'remote pairing not placed: the device does not answer that service'
      )
      return { kind: 'unavailable' }
    }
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
      return { kind: 'unavailable' }
    }

    return { kind: 'ready', record: made.record, how: made.how }
  } catch (error) {
    // This layer reports remote-pairing failure instead of throwing; cancellation is not optional, so never
    // swallow the user's Cancel as a successful install.
    if (
      options.signal?.aborted ||
      (error instanceof SignetError && error.code === ErrorCode.Aborted)
    )
      throw error
    ctx.deps.logger.warn('remote pairing not placed', { error })
    return { kind: 'unavailable', cause: error }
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

/** One merged dictionary: the classic keys use PascalCase and the remote keys snake_case, so none collide. */
const mergedPairingFile = (
  record: PairRecord,
  udid: string,
  remote: RemotePairingRecord
): Uint8Array =>
  serializeXmlPlist(
    createDict([
      ...Object.entries(pairRecordToPlist({ ...record, udid })),
      ...Object.entries(remotePairingPlist(remote))
    ])
  )

/** Wi-Fi debugging plus the classic pair-record bytes, when at least one target needs classic material. */
const prepareClassicPairing = async (
  ctx: DeviceContext,
  session: DeviceSession,
  needed: boolean,
  options: PlacePairingOptions
): Promise<
  { readonly record: PairRecord; readonly data: Uint8Array } | undefined
> => {
  if (!needed) return undefined
  if (options.enableWifiDebugging ?? true)
    await withinQuickOperation(
      ctx,
      session.enableWifiDebugging(),
      'enabling Wi-Fi debugging',
      options.signal
    )
  const record = await withinQuickOperation(
    ctx,
    withWifiMacAddress(session),
    'preparing the pairing file',
    options.signal
  )

  return { record, data: pairingFile(record, session.device.udid) }
}

/** Writes the pure remote targets and then each merged target, so a merged file never receives remote keys alone. */
const writeReadyPairings = async (
  ctx: DeviceContext,
  session: DeviceSession,
  remoteTargets: readonly AppFileTarget[],
  mergedTargets: readonly AppFileTarget[],
  classic: { readonly record: PairRecord; readonly data: Uint8Array },
  remote: RemotePairingRecord,
  signal: AbortSignal | undefined
): Promise<void> => {
  const remoteData = remotePairingFile(remote)
  for (const target of remoteTargets)
    await writeAppFile(ctx, session, target, remoteData, signal)
  if (mergedTargets.length === 0) return
  const mergedData = mergedPairingFile(
    classic.record,
    session.device.udid,
    remote
  )
  for (const target of mergedTargets)
    await writeAppFile(ctx, session, target, mergedData, signal)
}

/** The correct merged-target content when remote pairing is unsupported or deliberately disabled. */
const writeClassicMerged = async (
  ctx: DeviceContext,
  session: DeviceSession,
  targets: readonly AppFileTarget[],
  data: Uint8Array,
  signal: AbortSignal | undefined
): Promise<void> => {
  for (const target of targets)
    await writeAppFile(ctx, session, target, data, signal)
}

/**
 * Places this host's classic pairing file (pair record + UDID) at each classic target, verifying every write, and
 * on iOS 17.4 and later the remote pairing beside it. A target marked `format: "remote"` receives only the remote
 * pairing: remote-only apps must never get a file in the other format. A target marked `format: "merged"` receives
 * the classic file before iOS 17.4 and one merged dictionary containing the classic and remote keys on iOS 17.4 and later.
 */
export const placePairingFile = async (
  ctx: DeviceContext,
  session: DeviceSession,
  targets: readonly PairingFileTarget[],
  options: PlacePairingOptions = {}
): Promise<PlacedPairing> => {
  const classicTargets = targets
    .filter(
      (target) => target.format !== 'remote' && target.format !== 'merged'
    )
    .map(locationOf)
  const directRemoteTargets = targets
    .filter((target) => target.format === 'remote')
    .map(locationOf)
  const mergedTargets = targets
    .filter((target) => target.format === 'merged')
    .map(locationOf)

  const classic = await prepareClassicPairing(
    ctx,
    session,
    classicTargets.length > 0 || mergedTargets.length > 0,
    options
  )
  if (classic)
    for (const target of classicTargets)
      await writeAppFile(ctx, session, target, classic.data, options.signal)

  const remoteTargets = uniqueTargets([
    ...directRemoteTargets,
    ...remotePairingTargets(classicTargets)
  ])
  // A remote-only target has no classic fallback, so its explicit format overrides the default-off switch.
  // A merged target does have classic content and still respects `remotePairing: false`.
  const remoteOptions =
    directRemoteTargets.length > 0
      ? { ...options, remotePairing: true }
      : options
  const preparation =
    remoteTargets.length > 0 || mergedTargets.length > 0
      ? await prepareRemotePairing(ctx, session, remoteOptions)
      : { kind: 'disabled' as const }

  // A separate classic target (SideStore's) can fall back to classic-only placement. A remote-only target cannot,
  // and a merged target on a remote-capable device has no correct classic-only substitute: report the missing
  // required remote pairing as the recoverable failure it is instead of letting the install look successful.
  if (
    preparation.kind === 'unavailable' &&
    (directRemoteTargets.length > 0 || mergedTargets.length > 0)
  )
    throw new SignetError(ErrorCode.RemotePairingUnavailable, {
      message: 'the device did not provide the required remote pairing',
      cause: preparation.cause
    })

  let remote: readonly AppFileTarget[] = []
  let merged: readonly AppFileTarget[] = []
  let remoteHow: RemotePairingResult['how'] | undefined
  if (preparation.kind === 'ready' && classic) {
    await writeReadyPairings(
      ctx,
      session,
      remoteTargets,
      mergedTargets,
      classic,
      preparation.record,
      options.signal
    )
    remote = remoteTargets
    merged = mergedTargets
    remoteHow = preparation.how
  } else if (
    preparation.kind === 'ready' &&
    !classic &&
    remoteTargets.length > 0
  ) {
    // Remote-only targets do not need classic material (a device paired by code can still receive them).
    const data = remotePairingFile(preparation.record)
    for (const target of remoteTargets)
      await writeAppFile(ctx, session, target, data, options.signal)
    remote = remoteTargets
    remoteHow = preparation.how
  } else if (
    mergedTargets.length > 0 &&
    classic &&
    (preparation.kind === 'unsupported' || preparation.kind === 'disabled')
  ) {
    // Before iOS 17.4 (or when remote pairing was deliberately disabled) the classic file is the correct content
    // for a merged path. On a remote-capable device a classic-only file is not a substitute, so an unavailable
    // remote pairing writes nothing rather than a file the app's RP parser cannot use.
    await writeClassicMerged(
      ctx,
      session,
      mergedTargets,
      classic.data,
      options.signal
    )
    merged = mergedTargets
  }

  return { classic: classicTargets, remote, merged, ...compact({ remoteHow }) }
}
