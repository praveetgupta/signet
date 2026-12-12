// The Developer Portal page: what the Apple ID's team holds at Apple (certificates, App IDs, app groups, registered
// devices) and the provisioning profiles on a device, with the few changes the page offers: revoking a
// certificate, deleting an App ID, and removing profiles from the device.
import { createCertificateStore } from '@installer/application/certificate-store.ts'
import { createFlowRuntime } from '@installer/application/runtime.ts'
import { queryTeam } from '@installer/application/team.ts'
import type {
  DeviceProfileInfo,
  TeamAppGroups,
  TeamDevices,
  TeamQuery
} from '@installer/engine/types.ts'
import type { InstallerDeps } from '@installer/types.ts'
import type { DeveloperServices, RegisteredDevice, Team } from '@signet/apple'
import { compact, ErrorCode, isAbortError, SignetError } from '@signet/kernel'

/** Runs `use` with the account's developer services and the queried team. */
export const withTeam = async <T>(
  deps: InstallerDeps,
  query: TeamQuery,
  use: (developer: DeveloperServices, team: Team) => Promise<T>,
  signal?: AbortSignal
): Promise<T> => {
  const developer = await createFlowRuntime(
    deps,
    compact({ signal })
  ).developer(query.accountId)

  return use(
    developer,
    await queryTeam(deps, developer, {
      accountId: query.accountId,
      requested: query.teamId
    })
  )
}

/** The serial of the certificate this computer keeps for the team (with its key), if any. */
export const storedSerial = async (
  deps: InstallerDeps,
  accountId: string,
  teamId: string
): Promise<string | undefined> =>
  (
    await createCertificateStore(deps.secrets, deps.logger).load(
      accountId,
      teamId
    )
  )?.certificate.serialNumber

export const revokeCertificate = (
  deps: InstallerDeps,
  query: TeamQuery,
  serialNumber: string,
  signal?: AbortSignal
): Promise<void> =>
  withTeam(
    deps,
    query,
    async (developer, team) => {
      await developer.revokeCertificate(team, serialNumber)
      deps.logger.info('certificate revoked from the Developer Portal page', {
        team: team.id
      })
    },
    signal
  )

export const deleteAppId = (
  deps: InstallerDeps,
  query: TeamQuery,
  appIdId: string,
  signal?: AbortSignal
): Promise<void> =>
  withTeam(
    deps,
    query,
    async (developer, team) => {
      const { appIds } = await developer.appIds(team)
      const appId = appIds.find((candidate) => candidate.id === appIdId)
      if (!appId)
        throw new SignetError(ErrorCode.AppIdUnavailable, {
          message: 'no such App ID on the team',
          data: { appId: appIdId }
        })
      await developer.deleteAppId(team, appId)
      deps.logger.info('App ID deleted from the Developer Portal page', {
        identifier: appId.identifier
      })
    },
    signal
  )

export const teamAppGroups = (
  deps: InstallerDeps,
  query: TeamQuery,
  signal?: AbortSignal
): Promise<TeamAppGroups> =>
  withTeam(
    deps,
    query,
    async (developer, team) => ({
      team,
      groups: await developer.appGroups(team)
    }),
    signal
  )

/**
 * The team's Apple TVs, which Apple lists only under `tvos/`. A team that can't list them there still shows its
 * other devices.
 */
const appleTvs = async (
  deps: InstallerDeps,
  developer: DeveloperServices,
  team: Team
): Promise<RegisteredDevice[]> => {
  try {
    return await developer.devices(team, 'tvos')
  } catch (error) {
    if (isAbortError(error)) throw error
    deps.logger.warn('could not list the Apple TVs on the team', {
      cause: error
    })
    return []
  }
}

export const registeredDevices = (
  deps: InstallerDeps,
  query: TeamQuery,
  signal?: AbortSignal
): Promise<TeamDevices> =>
  withTeam(
    deps,
    query,
    async (developer, team) => {
      const [devices, tvs] = await Promise.all([
        developer.devices(team),
        appleTvs(deps, developer, team)
      ])
      const listed = new Set(devices.map((device) => device.udid.toLowerCase()))

      return {
        team,
        devices: [
          ...devices,
          ...tvs.filter((tv) => !listed.has(tv.udid.toLowerCase()))
        ]
      }
    },
    signal
  )

/** `ABCDE12345.com.example.app` → `com.example.app`; undefined for a wildcard or a missing one. */
const bundleIdOf = (applicationIdentifier: string | undefined) => {
  if (!applicationIdentifier || applicationIdentifier.includes('*')) return
  const dot = applicationIdentifier.indexOf('.')

  return dot < 0 ? undefined : applicationIdentifier.slice(dot + 1)
}

/** The provisioning profiles on the device, each with whether an installed app (or one of its extensions) uses it. */
export const deviceProfiles = async (
  deps: InstallerDeps,
  udid: string
): Promise<DeviceProfileInfo[]> => {
  const handle = await deps.devices.open(udid, { autoPair: false })
  try {
    const installed = (await handle.listApps('User')).map((app) => app.bundleId)
    const isUsed = (bundleId: string | undefined) =>
      bundleId !== undefined &&
      installed.some(
        (app) => bundleId === app || bundleId.startsWith(`${app}.`)
      )

    return (await handle.listProfiles()).map((profile) => {
      const bundleId = bundleIdOf(profile.applicationIdentifier)

      return compact({
        uuid: profile.uuid,
        name: profile.name,
        teamId: profile.teamId,
        bundleId,
        expiresAt: profile.expirationDate,
        isUsed: isUsed(bundleId)
      })
    })
  } finally {
    await handle.close()
  }
}

export const removeDeviceProfiles = async (
  deps: InstallerDeps,
  udid: string,
  uuids: readonly string[]
): Promise<void> => {
  const handle = await deps.devices.open(udid, { autoPair: false })
  try {
    for (const uuid of uuids) await handle.removeProfile(uuid)
    deps.logger.info('profiles removed from the Developer Portal page', {
      count: uuids.length
    })
  } finally {
    await handle.close()
  }
}
