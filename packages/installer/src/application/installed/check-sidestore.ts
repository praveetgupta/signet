// Repair SideStore's check: what keeps SideStore on a device from refreshing apps by itself. It reads the device (its
// lock and Developer Mode, the installed SideStore with its profile, Signet mark and the certificate inside it,
// and the pairing files in its Documents, the remote one checked with the device) and asks Apple which of the team's
// certificates still sign.
import { listInstalledApps } from '@installer/application/installed/list-installed.ts'
import {
  readMarker,
  readMarkerIdentity
} from '@installer/application/installed/marker.ts'
import { readRecords } from '@installer/application/installed/records.ts'
import { validCertificateSerials } from '@installer/application/installed/valid-certificates.ts'
import {
  classicPairingOf,
  remotePairingOf,
  usesRemotePairing
} from '@installer/application/pairing/pairing-state.ts'
import { createFlowRuntime } from '@installer/application/runtime.ts'
import { queryTeam } from '@installer/application/team.ts'
import type {
  InstalledApp,
  InstalledRecord,
  SideStoreCheck,
  SideStoreHealth,
  SideStoreSigner
} from '@installer/domain/types.ts'
import {
  CERTIFICATE_ID_KEY,
  SIDESTORE_BUNDLE_ID
} from '@installer/sidestore/constants.ts'
import type { InstallerDeps } from '@installer/types.ts'
import type { DeveloperServices, Team } from '@signet/apple'
import type { Channel } from '@signet/catalog'
import {
  type AppFileTarget,
  type DeviceHandle,
  PAIRING_APPS
} from '@signet/device'
import { compact, stringAt } from '@signet/kernel'

export type CheckSideStoreQuery = {
  readonly udid: string
  readonly accountId: string
  readonly teamId?: string
}

const SIDESTORE_APP_ID = 'sidestore'
const DEFAULT_CHANNEL: Channel = 'stable'

/** SideStore's bundle id as installed without customization: its own, or sideloaded as `<id>.<TEAMID>`. */
const isStockSideStore = (bundleId: string): boolean =>
  bundleId === SIDESTORE_BUNDLE_ID ||
  bundleId.startsWith(`${SIDESTORE_BUNDLE_ID}.`)

/** SideStore as Signet marked or recorded it, however its final bundle ID was customized. */
const isMarkedSideStore = (app: InstalledApp): boolean =>
  isStockSideStore(app.bundleId) ||
  app.marker?.originalBundleId === SIDESTORE_BUNDLE_ID ||
  app.record?.originalBundleId === SIDESTORE_BUNDLE_ID

const teamIdOf = (bundleId: string): string =>
  bundleId.slice(SIDESTORE_BUNDLE_ID.length + 1)

const sideStoreTargets = (
  bundleId: string,
  kind: 'files' | 'remoteFiles'
): AppFileTarget[] =>
  (PAIRING_APPS.find((app) => app.id === SIDESTORE_APP_ID)?.[kind] ?? []).map(
    (path) => ({ bundleId, path })
  )

/** The pairing file in SideStore's Documents: whose it is, by the host id this computer pairs with. */
const pairingOf = async (
  handle: DeviceHandle,
  bundleId: string
): Promise<SideStoreHealth['pairing']> =>
  (await classicPairingOf(handle, sideStoreTargets(bundleId, 'files'))).state

/** The remote pairing file in SideStore's Documents: whether it is this computer's, and the device accepts it. */
const sideStoreRemotePairingOf = (
  handle: DeviceHandle,
  bundleId: string,
  iosVersion: string | undefined
): Promise<SideStoreHealth['remotePairing']> =>
  usesRemotePairing(iosVersion)
    ? remotePairingOf(handle, sideStoreTargets(bundleId, 'remoteFiles'))
    : Promise.resolve('not-needed')

/** The latest version on SideStore's channel; undefined when the catalog can't be reached. */
const latestVersion = async (
  deps: InstallerDeps,
  channel: Channel
): Promise<string | undefined> => {
  try {
    return (await deps.catalog.resolve(SIDESTORE_APP_ID, channel)).version
  } catch {
    return undefined
  }
}

const channelOf = (
  app: InstalledApp | undefined,
  embeddedMarker: InstalledApp['marker'] | undefined,
  recorded: InstalledRecord | undefined
): Channel => {
  const origin =
    app?.record?.origin ??
    app?.marker?.origin ??
    embeddedMarker?.origin ??
    recorded?.origin

  return origin?.kind === 'catalog' && origin.channel
    ? origin.channel
    : DEFAULT_CHANNEL
}

const signerOf = (
  teamId: string,
  team: Team,
  teams: readonly Team[]
): SideStoreSigner => {
  if (teamId === team.id) return 'team'

  return teams.some((candidate) => candidate.id === teamId)
    ? 'other-team'
    : 'other-apple-id'
}

/** The certificates of the team that signed it, when it's one of the Apple ID's teams. */
const serialsFor = async (
  deps: InstallerDeps,
  developer: DeveloperServices,
  teams: readonly Team[],
  teamId: string
): Promise<ReadonlySet<string> | undefined> => {
  const signer = teams.find((candidate) => candidate.id === teamId)

  return signer ? validCertificateSerials(deps, developer, signer) : undefined
}

const signingOf = (
  marker: InstalledApp['marker'] | undefined,
  valid: ReadonlySet<string> | undefined
): SideStoreHealth['signing'] => {
  const serial = marker?.certificateSerial

  if (!(serial && valid)) return 'unknown'

  return valid.has(serial.toUpperCase()) ? 'valid' : 'revoked'
}

const ownCertificateOf = (
  serial: string | undefined,
  valid: ReadonlySet<string> | undefined
): SideStoreHealth['ownCertificate'] => {
  if (!serial) return 'missing'

  return valid?.has(serial.toUpperCase()) ? 'valid' : 'other'
}

export const checkSideStore = async (
  deps: InstallerDeps,
  query: CheckSideStoreQuery,
  signal?: AbortSignal
): Promise<SideStoreCheck> => {
  const developer = await createFlowRuntime(
    deps,
    compact({ signal })
  ).developer(query.accountId)
  const teams = await developer.teams()
  const team = await queryTeam(deps, developer, {
    accountId: query.accountId,
    requested: query.teamId
  })
  const handle = await deps.devices.open(query.udid, { autoPair: false })

  try {
    const { locked, developerMode, info } = await handle.check()

    // A locked device keeps its apps' containers closed: there's nothing more to read until it's unlocked.
    if (locked) return { locked, developerMode }

    const onDevice = await handle.listApps('User')
    const listedApps = await listInstalledApps(
      deps,
      query.udid,
      teams.map((candidate) => candidate.id)
    )
    const markedListed = listedApps.filter(isMarkedSideStore)
    const listed =
      markedListed.find((app) => app.teamId === team.id) ?? markedListed.at(0)
    const matchingRecords = (await readRecords(deps, query.udid)).filter(
      (record) =>
        record.originalBundleId === SIDESTORE_BUNDLE_ID &&
        onDevice.some((app) => app.bundleId === record.bundleId)
    )
    const recorded =
      matchingRecords.find((record) => record.teamId === team.id) ??
      matchingRecords.at(0)
    const markedCandidates = onDevice.flatMap((app) => {
      const identity = readMarkerIdentity(app.raw, app.bundleId)

      return identity?.originalBundleId === SIDESTORE_BUNDLE_ID
        ? [{ app, identity }]
        : []
    })
    const marked =
      markedCandidates.find(({ identity }) => identity.teamId === team.id) ??
      markedCandidates.at(0)
    const embeddedMarker =
      marked?.identity.teamId === undefined
        ? undefined
        : readMarker(marked.app.raw, {
            bundleId: marked.app.bundleId,
            teamId: marked.identity.teamId
          })
    const installed =
      onDevice.find((app) => app.bundleId === listed?.bundleId) ??
      onDevice.find((app) => app.bundleId === recorded?.bundleId) ??
      marked?.app ??
      onDevice.find((app) => isStockSideStore(app.bundleId))

    if (!installed) return { locked, developerMode }

    const teamId =
      listed?.teamId ??
      recorded?.teamId ??
      marked?.identity.teamId ??
      teamIdOf(installed.bundleId)
    const valid = await serialsFor(deps, developer, teams, teamId)
    const channel = channelOf(listed, embeddedMarker, recorded)

    return {
      locked,
      developerMode,
      sideStore: compact({
        bundleId: installed.bundleId,
        version: installed.shortVersion ?? installed.version,
        latest: await latestVersion(deps, channel),
        channel,
        signedBy: signerOf(teamId, team, teams),
        expiresAt: listed?.expiresAt,
        customize:
          listed?.marker?.customize ??
          listed?.record?.customize ??
          recorded?.customize ??
          embeddedMarker?.customize,
        signing: signingOf(listed?.marker ?? embeddedMarker, valid),
        ownCertificate: ownCertificateOf(
          stringAt(installed.raw, CERTIFICATE_ID_KEY),
          valid
        ),
        pairing: await pairingOf(handle, installed.bundleId),
        remotePairing: await sideStoreRemotePairingOf(
          handle,
          installed.bundleId,
          info.productVersion
        )
      })
    }
  } finally {
    await handle.close()
  }
}
