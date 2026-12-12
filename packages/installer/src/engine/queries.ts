// Read-only questions the UI asks between runs. They never prompt: an account that needs signing in again fails
// with `apple.session_expired`, an open team choice with `installer.team_required`.
import { catalogReleases } from '@installer/application/catalog-releases.ts'
import {
  exportCertificate,
  importCertificate
} from '@installer/application/certificate-transfer.ts'
import {
  deviceApps,
  revealDeveloperMode
} from '@installer/application/device-apps.ts'
import { checkSideStore } from '@installer/application/installed/check-sidestore.ts'
import { listInstalledApps } from '@installer/application/installed/list-installed.ts'
import { planRefresh } from '@installer/application/installed/refresh-plan.ts'
import { removeInstalledApp } from '@installer/application/installed/remove-app.ts'
import {
  devicePairingFile,
  newRemotePairing,
  pairingFiles,
  placeAppPairing,
  removeAppPairing
} from '@installer/application/pairing/pairing-files.ts'
import {
  deleteAppId,
  deviceProfiles,
  registeredDevices,
  removeDeviceProfiles,
  revokeCertificate,
  storedSerial,
  teamAppGroups,
  withTeam
} from '@installer/application/portal.ts'
import { createFlowRuntime } from '@installer/application/runtime.ts'
import { systemCheck } from '@installer/application/system-check.ts'
import { planInstall } from '@installer/engine/plan.ts'
import type { EngineQueries } from '@installer/engine/types.ts'
import type { InstallerDeps } from '@installer/types.ts'
import { withSupplementaryArtwork } from '@signet/catalog'
import type { DeviceCheck, DeviceHandle } from '@signet/device'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

/** How long reading a device's status may take: past it the answer is an error the user can retry, not a spinner. */
const STATUS_TIMEOUT_MS = 30_000

/** Rejects with `device.timeout` after `ms`, unless `work` is done by then. */
const within = <T>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new SignetError(ErrorCode.DeviceTimeout, {
            message: 'the device did not answer in time'
          })
        ),
      ms
    )
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })

// Pairing waits for the user to tap Trust, so only the plain read is bounded. The bound covers opening too, and
// once a handle exists it is closed even when the status answer never comes; a late-opening handle closes itself.
const readStatus = async (
  deps: InstallerDeps,
  udid: string,
  autoPair: boolean
): Promise<DeviceCheck> => {
  let handle: DeviceHandle | undefined
  let abandoned = false
  const read = (async (): Promise<DeviceCheck> => {
    const opened = await deps.devices.open(udid, { autoPair })
    handle = opened
    if (abandoned) {
      await opened.close()
      throw new SignetError(ErrorCode.DeviceTimeout, {
        message: 'the device did not answer in time'
      })
    }
    return opened.check()
  })()

  if (autoPair) {
    try {
      return await read
    } finally {
      await handle?.close()
    }
  }

  try {
    return await within(read, STATUS_TIMEOUT_MS)
  } finally {
    abandoned = true
    await handle?.close()
  }
}

const deviceStatus = (
  deps: InstallerDeps,
  udid: string,
  autoPair: boolean
): Promise<DeviceCheck> => readStatus(deps, udid, autoPair)

export const createEngineQueries = (deps: InstallerDeps): EngineQueries => ({
  listDevices: () => deps.devices.listDevices(),
  systemCheck: () => systemCheck(deps),
  deviceStatus: (udid) => deviceStatus(deps, udid, false),
  pairDevice: (udid) => deviceStatus(deps, udid, true),
  codePairedDevices: () => deps.devices.codePairedDevices(),
  forgetCodePaired: (udid) => deps.devices.forgetCodePaired(udid),
  listAccounts: () => deps.apple.accounts.list(),
  canSaveAccounts: async () => (await deps.secrets.isPersistent?.()) ?? true,
  listTeams: async (accountId, signal) =>
    (
      await createFlowRuntime(deps, compact({ signal })).developer(accountId)
    ).teams(),
  catalogApps: async (signal) =>
    withSupplementaryArtwork((await deps.catalog.manifest(signal)).apps),
  recommendedChannel: (appId, iosVersion, signal) =>
    deps.catalog.recommendedChannel(appId, iosVersion, signal),
  appIdQuota: (query, signal) =>
    withTeam(
      deps,
      query,
      async (developer, team) => ({
        team,
        ...(await developer.appIds(team))
      }),
      signal
    ),
  listCertificates: (query, signal) =>
    withTeam(
      deps,
      query,
      async (developer, team) =>
        compact({
          team,
          certificates: await developer.certificates(team),
          storedSerial: await storedSerial(deps, query.accountId, team.id)
        }),
      signal
    ),
  planInstall: (input, options) => planInstall(deps, input, options),
  listSources: (signal) => deps.catalog.sources.list(signal),
  sourceApps: (signal) => deps.catalog.sources.apps(signal),
  appIcon: (url, signal) => deps.catalog.icon(url, signal),
  checkSource: (url, signal) => deps.catalog.sources.check(url, signal),
  addSource: (url, signal) => deps.catalog.sources.add(url, signal),
  removeSource: (id) => deps.catalog.sources.remove(id),
  setSourceEnabled: (id, enabled) =>
    deps.catalog.sources.setEnabled(id, enabled),
  refreshSources: (id, signal) => deps.catalog.sources.refresh(id, signal),
  installedApps: ({ udid, teamIds }) => listInstalledApps(deps, udid, teamIds),
  removeApp: ({ udid, bundleId }) => removeInstalledApp(deps, udid, bundleId),
  refreshPlan: (query, signal) => planRefresh(deps, query, signal),
  checkSideStore: (query, signal) => checkSideStore(deps, query, signal),
  catalogReleases: (appId, channel, signal) =>
    catalogReleases(deps, appId, channel, signal),
  deviceApps: (udid) => deviceApps(deps, udid),
  revealDeveloperMode: (udid) => revealDeveloperMode(deps, udid),
  anisetteServers: () => deps.apple.anisette.overview(),
  chooseAnisetteServer: (choice) => deps.apple.anisette.choose(choice),
  addAnisetteServer: (input) => deps.apple.anisette.addServer(input),
  updateAnisetteServer: (address, input) =>
    deps.apple.anisette.updateServer(address, input),
  removeAnisetteServer: (address) => deps.apple.anisette.removeServer(address),
  testAnisetteServer: (address) => deps.apple.anisette.test(address),
  updateAnisetteServerList: () => deps.apple.anisette.updateList(),
  revokeCertificate: (query, serialNumber, signal) =>
    revokeCertificate(deps, query, serialNumber, signal),
  deleteAppId: (query, appIdId, signal) =>
    deleteAppId(deps, query, appIdId, signal),
  appGroups: (query, signal) => teamAppGroups(deps, query, signal),
  registeredDevices: (query, signal) => registeredDevices(deps, query, signal),
  deviceProfiles: (udid) => deviceProfiles(deps, udid),
  removeDeviceProfiles: (udid, uuids) =>
    removeDeviceProfiles(deps, udid, uuids),
  pairingFiles: (query) => pairingFiles(deps, query),
  placeAppPairing: (input) => placeAppPairing(deps, input),
  removeAppPairing: (query) => removeAppPairing(deps, query),
  newRemotePairing: (query) => newRemotePairing(deps, query),
  devicePairingFile: (udid) => devicePairingFile(deps, udid),
  exportCertificate: (query, password, signal) =>
    exportCertificate(deps, query, password, signal),
  importCertificate: (query, p12, password, signal) =>
    importCertificate(deps, query, p12, password, signal)
})
