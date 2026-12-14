// Apps that read a classic lockdown or iOS 17.4+ remote pairing file from their Documents folder, and the exact
// file names each expects. Data, not code: add an app by adding an entry.
//
// Either file carries device-connection credentials: whoever holds it can drive pairing-protected device services.
// So an installed app only matches as itself (the original bundle ID, which no other team can register) or as a copy
// sideloaded by one of the user's own teams (`<original>.<TEAMID>`). Callers still confirm targets with the user.
import type {
  FindPairingAppsOptions,
  PairingApp,
  PairingAppMatch
} from '@device/domain/types.ts'

export const PAIRING_APPS: readonly PairingApp[] = [
  {
    id: 'sidestore',
    name: 'SideStore',
    bundleId: 'com.SideStore.SideStore',
    // Current builds read PairingFile_Lockdown.plist; older builds read (and newer ones migrate) the legacy name.
    files: [
      'Documents/PairingFile_Lockdown.plist',
      'Documents/ALTPairingFile.mobiledevicepairing'
    ],
    remoteFiles: ['Documents/PairingFile_RemoteRP.plist']
  },
  {
    id: 'livecontainer',
    name: 'LiveContainer + SideStore',
    bundleId: 'com.kdt.livecontainer',
    // SideStore runs inside LiveContainer with its own Documents folder.
    files: [
      'Documents/SideStore/Documents/PairingFile_Lockdown.plist',
      'Documents/SideStore/Documents/ALTPairingFile.mobiledevicepairing'
    ],
    remoteFiles: ['Documents/SideStore/Documents/PairingFile_RemoteRP.plist']
  },
  {
    id: 'stikdebug',
    name: 'StikDebug',
    bundleId: 'com.stik.stikdebug',
    // Current StikDebug reads and writes this path with the iOS 17.4+ RP pairing format, not the classic
    // lockdown pair record. Writing a classic file here makes the app report it invalid.
    files: [],
    remoteFiles: ['Documents/pairingFile.plist']
  },
  {
    id: 'stikstore',
    name: 'StikStore',
    bundleId: 'app.stik.store',
    files: ['Documents/pairingFile.plist']
  },
  {
    id: 'feather',
    name: 'Feather',
    bundleId: 'thewonderofyou.Feather',
    // Feather's IDeviceKit reads this one path as a classic pairing for its heartbeat provider and, on iOS 17.4+,
    // also as an RP pairing for RSD tunnels. Both idevice parsers ignore unrelated keys, so the merged format
    // iloader writes satisfies both.
    files: [],
    mergedFiles: ['Documents/pairingFile.plist']
  },
  {
    id: 'reynard',
    name: 'Reynard',
    bundleId: 'com.minh-ton.Reynard',
    // Reynard's JIT support reads only the RP pairing format; classic keys are unnecessary but harmless in a
    // merged import. Keep Signet's own write remote-only, as for StikDebug.
    files: [],
    remoteFiles: ['Documents/pairingFile.plist']
  },
  {
    id: 'linuxrunner',
    name: 'LinuxRunner',
    bundleId: 'dev.linuxrunner.app',
    // LinuxRunner's built-in JIT runs the same StikJIT library as StikDebug inside its helper extension, so it
    // reads only the iOS 17.4+ RP pairing format. It stores the imported pairing file at this container path.
    files: [],
    remoteFiles: [
      'Library/Application Support/JIT/pairing.mobiledevicepairing'
    ],
    // The pairing file lives in Library/Application Support rather than the shared Documents folder.
    container: true
  },
  {
    id: 'playport',
    name: 'Playport',
    bundleId: 'dev.playport.app',
    // Playport's built-in JIT helper imports only the RP pairing into its Keychain; a classic lockdown pairing
    // must never be written at this path.
    files: [],
    remoteFiles: ['Documents/StikJIT/pairingFile.plist'],
    // Playport does not share its Documents folder, but a development-signed copy can be accessed by container.
    container: true
  }
]

/** iOS 17.4, the first with remote pairing over the lockdown service. */
const REMOTE_PAIRING_MIN_IOS = [17, 4] as const

export const supportsRemotePairing = (
  version: readonly [number, number, number]
): boolean => {
  const [major, minor] = version
  const [minMajor, minMinor] = REMOTE_PAIRING_MIN_IOS

  return major > minMajor || (major === minMajor && minor >= minMinor)
}

/**
 * The remote pairing files to write next to classic pairing `targets`: for each target that is one of an app's
 * classic files, that app's remote files, once each.
 */
export const remotePairingTargets = <
  T extends { bundleId: string; path: string }
>(
  targets: readonly T[],
  apps: readonly PairingApp[] = PAIRING_APPS
): { bundleId: string; path: string }[] => {
  const found = new Map<string, { bundleId: string; path: string }>()
  for (const target of targets) {
    const app = apps.find((candidate) => candidate.files.includes(target.path))
    for (const path of app?.remoteFiles ?? [])
      found.set(`${target.bundleId}/${path}`, {
        bundleId: target.bundleId,
        path
      })
  }
  return [...found.values()]
}

/**
 * The write targets `placePairingFile` needs for `app`: its classic files when it reads one, its remote files
 * marked as remote when it is remote-only, and its merged files marked as merged. An app with separate classic and
 * remote files gets only its classic files here because `placePairingFile` derives and writes the remote files
 * beside them.
 */
export const pairingWriteTargets = (
  app: PairingApp,
  bundleId: string
): readonly {
  readonly bundleId: string
  readonly path: string
  readonly format?: 'remote' | 'merged'
  readonly mode?: 'container'
}[] => {
  const mode = app.container ? { mode: 'container' as const } : {}
  const merged = (app.mergedFiles ?? []).map((path) => ({
    bundleId,
    path,
    format: 'merged' as const,
    ...mode
  }))
  if (app.files.length > 0)
    return [
      ...app.files.map((path) => ({ bundleId, path, ...mode })),
      ...merged
    ]

  return [
    ...(app.remoteFiles ?? []).map((path) => ({
      bundleId,
      path,
      format: 'remote' as const,
      ...mode
    })),
    ...merged
  ]
}

/** True when `installed` is `original`, or `original.<TEAMID>` for one of `teamIds` (the user's own teams). */
export const matchesBundleId = (
  installed: string,
  original: string,
  teamIds: ReadonlySet<string>
): boolean =>
  installed === original ||
  (installed.startsWith(`${original}.`) &&
    teamIds.has(installed.slice(original.length + 1)))

/** The pairing apps among `installedBundleIds`. */
export const findPairingApps = (
  installedBundleIds: Iterable<string>,
  options: FindPairingAppsOptions
): PairingAppMatch[] => {
  const teamIds = new Set(options.teamIds)
  const apps = options.apps ?? PAIRING_APPS
  const matches: PairingAppMatch[] = []
  for (const bundleId of installedBundleIds) {
    const app = apps.find((candidate) =>
      matchesBundleId(bundleId, candidate.bundleId, teamIds)
    )
    if (app) matches.push({ app, bundleId })
  }
  return matches
}
