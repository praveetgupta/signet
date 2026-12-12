// Answers a query by calling the Engine method it names.

import { toPlanInstallInput } from '@rpc/application/server/inputs.ts'
import type {
  QueryContext,
  QueryHandlers,
  RunQuery
} from '@rpc/application/server/types.ts'
import type { ResolveIpa } from '@rpc/domain/ports/resolve-ipa.ts'
import type { QueryCall } from '@rpc/domain/protocol/types.ts'
import type { Engine } from '@signet/installer'
import { compact } from '@signet/kernel'

const queryHandlers = (
  engine: Engine,
  resolveIpa: ResolveIpa
): QueryHandlers => ({
  listDevices: () => engine.listDevices(),
  deviceStatus: ([udid]) => engine.deviceStatus(udid),
  deviceApps: ([udid]) => engine.deviceApps(udid),
  revealDeveloperMode: ([udid]) => engine.revealDeveloperMode(udid),
  systemCheck: () => engine.systemCheck(),
  pairDevice: ([udid]) => engine.pairDevice(udid),
  codePairedDevices: () => engine.codePairedDevices(),
  forgetCodePaired: ([udid]) => engine.forgetCodePaired(udid),
  listAccounts: () => engine.listAccounts(),
  canSaveAccounts: () => engine.canSaveAccounts(),
  anisetteServers: () => engine.anisetteServers(),
  chooseAnisetteServer: ([choice]) =>
    engine.chooseAnisetteServer(compact(choice)),
  addAnisetteServer: ([input]) => engine.addAnisetteServer(input),
  updateAnisetteServer: ([address, input]) =>
    engine.updateAnisetteServer(address, input),
  removeAnisetteServer: ([address]) => engine.removeAnisetteServer(address),
  testAnisetteServer: ([address]) => engine.testAnisetteServer(address),
  updateAnisetteServerList: () => engine.updateAnisetteServerList(),
  revokeCertificate: ([query, serialNumber], signal) =>
    engine.revokeCertificate(compact(query), serialNumber, signal),
  deleteAppId: ([query, appIdId], signal) =>
    engine.deleteAppId(compact(query), appIdId, signal),
  appGroups: ([query], signal) => engine.appGroups(compact(query), signal),
  registeredDevices: ([query], signal) =>
    engine.registeredDevices(compact(query), signal),
  deviceProfiles: ([udid]) => engine.deviceProfiles(udid),
  removeDeviceProfiles: ([udid, uuids]) =>
    engine.removeDeviceProfiles(udid, uuids),
  pairingFiles: ([query]) => engine.pairingFiles(query),
  placeAppPairing: ([input]) => engine.placeAppPairing(compact(input)),
  removeAppPairing: ([query]) => engine.removeAppPairing(query),
  newRemotePairing: ([query]) => engine.newRemotePairing(query),
  devicePairingFile: ([udid]) => engine.devicePairingFile(udid),
  exportCertificate: ([query, password], signal) =>
    engine.exportCertificate(compact(query), password, signal),
  importCertificate: ([query, p12, password], signal) =>
    engine.importCertificate(compact(query), p12, password, signal),
  signOut: ([accountId]) => engine.signOut(accountId),
  listTeams: ([accountId], signal) => engine.listTeams(accountId, signal),
  catalogApps: (_args, signal) => engine.catalogApps(signal),
  catalogReleases: ([appId, channel], signal) =>
    engine.catalogReleases(appId, channel, signal),
  recommendedChannel: ([appId, iosVersion], signal) =>
    engine.recommendedChannel(appId, iosVersion, signal),
  appIdQuota: ([query], signal) => engine.appIdQuota(compact(query), signal),
  listCertificates: ([query], signal) =>
    engine.listCertificates(compact(query), signal),
  planInstall: async ([input], signal, context) =>
    engine.planInstall(
      await toPlanInstallInput(input, { resolveIpa, engine }, signal),
      compact({ signal, onProgress: context?.onProgress })
    ),
  listSources: (_args, signal) => engine.listSources(signal),
  sourceApps: (_args, signal) => engine.sourceApps(signal),
  appIcon: ([url], signal) => engine.appIcon(url, signal),
  checkSource: ([url], signal) => engine.checkSource(url, signal),
  addSource: ([url], signal) => engine.addSource(url, signal),
  removeSource: ([id]) => engine.removeSource(id),
  setSourceEnabled: ([id, enabled]) => engine.setSourceEnabled(id, enabled),
  refreshSources: ([id], signal) => engine.refreshSources(id, signal),
  installedApps: ([query]) => engine.installedApps(query),
  removeApp: ([input]) => engine.removeApp(input),
  refreshPlan: ([query], signal) => engine.refreshPlan(compact(query), signal),
  checkSideStore: ([query], signal) =>
    engine.checkSideStore(compact(query), signal)
})

export const createQueryRunner = (
  engine: Engine,
  resolveIpa: ResolveIpa
): RunQuery => {
  const handlers = queryHandlers(engine, resolveIpa)

  // The union of handlers cannot be called with the union of calls; `method` pairs them up.
  return (call, signal, context) =>
    (
      handlers[call.method] as (
        args: QueryCall['args'],
        signal: AbortSignal,
        context?: QueryContext
      ) => Promise<unknown>
    )(call.args, signal, context)
}
