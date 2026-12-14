// Pairing files for the fake Engine: SideStore with this computer's files, StikDebug with another computer's
// remote pairing, LiveContainer/Feather/Reynard with none, Playport remote-only with none, and two apps of the
// user's own, one with a pairing file placed.
import { ErrorCode, SignetError } from '@signet/kernel'
import type { Engine } from '@signet/rpc'
import { isPairingPath } from '@ui/features/apps/utils/is-pairing-path.ts'
import type { AppPairing } from '@ui/services/engine/types.ts'

const TEAM = 'FAKETEAM01'
type PairingQueries = Pick<
  Engine,
  | 'pairingFiles'
  | 'placeAppPairing'
  | 'removeAppPairing'
  | 'newRemotePairing'
  | 'devicePairingFile'
>

const seed = (): AppPairing[] => [
  {
    bundleId: `com.SideStore.SideStore.${TEAM}`,
    name: 'SideStore',
    kind: 'known',
    classic: 'this-computer',
    placedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    remote: 'accepted'
  },
  {
    bundleId: `com.kdt.livecontainer.beta.${TEAM}`,
    name: 'LiveContainer - BETA NOT MEANT FOR USE YET',
    kind: 'known',
    classic: 'missing',
    remote: 'missing'
  },
  {
    bundleId: `com.stik.stikdebug.${TEAM}`,
    name: 'StikDebug',
    kind: 'known',
    remote: 'other-computer'
  },
  {
    bundleId: `dev.playport.app.${TEAM}`,
    name: 'Playport',
    kind: 'known',
    remote: 'missing'
  },
  {
    bundleId: `thewonderofyou.Feather.${TEAM}`,
    name: 'Feather',
    kind: 'known',
    classic: 'missing',
    remote: 'missing'
  },
  {
    bundleId: `com.minh-ton.Reynard.${TEAM}`,
    name: 'Reynard',
    kind: 'known',
    remote: 'missing'
  },
  {
    bundleId: `app.signet.demo.cometplayer.${TEAM}`,
    name: 'CometPlayer',
    kind: 'own',
    classic: 'this-computer',
    path: 'Documents/pairingFile.plist'
  },
  {
    bundleId: `com.example.mygame.${TEAM}`,
    name: 'MyGame',
    kind: 'own',
    classic: 'missing'
  }
]

export const createFakePairing = (
  wait: () => Promise<void>
): PairingQueries => {
  let apps = seed()
  const update = (
    bundleId: string,
    change: (app: AppPairing) => AppPairing
  ) => {
    if (!apps.some((app) => app.bundleId === bundleId))
      throw new SignetError(ErrorCode.PairingAppNotFound)
    apps = apps.map((app) => (app.bundleId === bundleId ? change(app) : app))
  }

  return {
    pairingFiles: async () => apps,
    placeAppPairing: async ({ bundleId, path }) => {
      if (path !== undefined && !isPairingPath(path))
        throw new SignetError(ErrorCode.PairingPathInvalid)
      await wait()
      update(bundleId, (app) => ({
        ...app,
        ...(app.classic === undefined
          ? {}
          : {
              classic: 'this-computer' as const,
              placedAt: new Date()
            }),
        ...(app.remote === undefined ? {} : { remote: 'accepted' as const }),
        ...(app.kind === 'own'
          ? { path: path ?? app.path ?? 'Documents/pairingFile.plist' }
          : {})
      }))
    },
    removeAppPairing: async ({ bundleId }) => {
      await wait()
      update(bundleId, ({ placedAt: _, path: __, ...app }) => ({
        ...app,
        ...(app.classic === undefined ? {} : { classic: 'missing' as const }),
        ...(app.remote === undefined ? {} : { remote: 'missing' as const })
      }))
    },
    newRemotePairing: async () => {
      await wait()
      apps = apps.map((app) => {
        if (app.remote === undefined) return app
        const merged = app.bundleId.startsWith('thewonderofyou.Feather.')

        return {
          ...app,
          remote: 'accepted',
          ...(merged
            ? { classic: 'this-computer' as const, placedAt: new Date() }
            : {})
        }
      })
    },
    devicePairingFile: async (udid) =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>UDID</key><string>${udid}</string></dict></plist>\n`
  }
}
