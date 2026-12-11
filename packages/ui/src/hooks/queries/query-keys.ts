// Every Engine query's cache key, in one place: invalidating `accounts` refreshes an account's teams, quota and
// certificates too, because their keys start with it.
import type { LogFilter } from '@signet/kernel'
import type { RemotePlanInstallInput, TeamQuery } from '@signet/rpc'

const teamKey = ({ accountId, teamId }: TeamQuery) =>
  ['accounts', accountId, 'team', teamId ?? null] as const

export const queryKeys = {
  devices: ['devices'] as const,
  /** Whether the OS refuses local network access (macOS), so devices on Wi-Fi can't be found: from the feed. */
  localNetworkDenied: ['local-network-denied'] as const,
  /** The Apple TVs and Vision Pros paired by code, whether or not they're on the network. */
  codePaired: ['code-paired'] as const,
  deviceStatus: (udid: string | undefined) =>
    ['devices', udid ?? null, 'status'] as const,
  accounts: ['accounts'] as const,
  canSaveAccounts: ['accounts', 'can-save'] as const,
  /** Every query about one account (its teams, quota, certificates). */
  account: (accountId: string) => ['accounts', accountId] as const,
  teams: (accountId: string | undefined) =>
    ['accounts', accountId ?? null, 'teams'] as const,
  catalogApps: ['catalog', 'apps'] as const,
  /** Every query about app sources: the list and their apps. */
  sources: ['sources'] as const,
  sourceList: ['sources', 'list'] as const,
  sourceApps: ['sources', 'apps'] as const,
  /** One validated source/catalog app icon, keyed by its exact remote URL. */
  appIcon: (url: string | undefined) => ['app-icon', url ?? null] as const,
  /** Every query about installed apps (refreshed when a run ends). */
  apps: ['installed-apps'] as const,
  installedApps: (udid: string | undefined, teamIds: readonly string[]) =>
    ['installed-apps', udid ?? null, teamIds.join(',')] as const,
  /** The device's apps the on-device checklist looks for; under `apps`, so a run ending reads them again. */
  deviceApps: (udid: string | undefined) =>
    ['installed-apps', 'device', udid ?? null] as const,
  /** Repair SideStore's check; under `apps`, so it's read again when a run ends. */
  sideStoreCheck: (udid: string | undefined, accountId: string | undefined) =>
    ['installed-apps', 'sidestore', udid ?? null, accountId ?? null] as const,
  catalogReleases: (appId: string, channel?: 'stable' | 'nightly') =>
    ['catalog', appId, 'releases', channel ?? 'all'] as const,
  recommendedChannel: (appId: string, iosVersion: string | undefined) =>
    ['catalog', appId, 'channel', iosVersion ?? null] as const,
  appIdQuota: (query: TeamQuery | undefined) =>
    query ? ([...teamKey(query), 'appIdQuota'] as const) : ['idle'],
  certificates: (query: TeamQuery | undefined) =>
    query ? ([...teamKey(query), 'certificates'] as const) : ['idle'],
  appGroups: (query: TeamQuery | undefined) =>
    query ? ([...teamKey(query), 'appGroups'] as const) : ['idle'],
  registeredDevices: (query: TeamQuery | undefined) =>
    query ? ([...teamKey(query), 'registeredDevices'] as const) : ['idle'],
  /** The provisioning profiles on a device; under `apps`, so a run ending reads them again. */
  deviceProfiles: (udid: string | undefined) =>
    ['installed-apps', 'profiles', udid ?? null] as const,
  /** Whose pairing files each app holds; under `apps`, so a run ending reads them again. */
  pairingFiles: (udid: string | undefined, teamIds: readonly string[]) =>
    ['installed-apps', 'pairing', udid ?? null, teamIds.join(',')] as const,
  /** The setup guide's check of this computer. */
  systemCheck: ['system-check'] as const,
  planInstall: (input: RemotePlanInstallInput | undefined) =>
    ['plan', input ?? null] as const,
  /** The host's IPA download cache (Settings). */
  downloadCache: ['download-cache'] as const,
  /** The anisette servers, the choice and SideStore's list's age (Settings). */
  anisette: ['anisette'] as const,
  /** Pages of the Engine's log buffer for one filter; never cached between visits to Logs. */
  logs: (filter: LogFilter) => ['logs', 'lines', filter] as const,
  logLevel: ['logs', 'level'] as const
}
