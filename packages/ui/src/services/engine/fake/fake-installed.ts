// Installed apps for the fake Engine: SideStore from the catalog (5 days left), CometPlayer from a file (6 days left;
// 1 in scenario `apps-due`, inside the refresh window), a LiveContainer build from SideStore's fake source with a newer version there, and an
// app another tool signed with the same team. Refreshing or updating an app gives it 7 more days; Remove deletes it.
// Scenario `apps-expired` starts with CometPlayer expired, `apps-profile-gone` with CometPlayer expired and its profile removed
// by iOS; `no-apps` with nothing installed. Nothing is due by default,
// so automatic refresh doesn't start a run in every test. Apps whose mark names their certificate refresh with a
// new profile only; CometPlayer (installed before marks) and the other tool's app are installed again.
import { bytesFileSource, ErrorCode, SignetError } from '@signet/kernel'
import type { Engine } from '@signet/rpc'
import { fakeAppFor } from '@ui/services/engine/fake/fake-apps.ts'
import { fakeReleaseSha256 } from '@ui/services/engine/fake/fake-release-sha.ts'
import type { FakeInstalledApp } from '@ui/services/engine/fake/types.ts'

const DAY_MS = 24 * 60 * 60 * 1000

/** The catalog apps that are SideStore, alone or inside LiveContainer. */
const SIDESTORE_CATALOG_IDS = ['sidestore', 'livecontainer-sidestore']
const TEAM = 'FAKETEAM01'
const OTHER_TEAM = 'FAKETEAM02'
const LIFETIME_DAYS = 7
const CERTIFICATE = 'FAKECERT01'

const inDays = (days: number) => new Date(Date.now() + days * DAY_MS)

const record = (
  bundleId: string,
  originalBundleId: string,
  name: string,
  version: string,
  origin: NonNullable<FakeInstalledApp['record']>['origin'],
  teamId = TEAM
) => ({
  udid: '',
  bundleId,
  originalBundleId,
  teamId,
  name,
  version,
  origin,
  installedAt: new Date().toISOString(),
  keptKey: `${bundleId}.ipa`
})

/** A refresh, an update or a new install gives the app a new profile: 7 more days. */
const withNewProfile = ({
  profileGone: _gone,
  ...app
}: FakeInstalledApp): FakeInstalledApp => ({
  ...app,
  expiresAt: inDays(LIFETIME_DAYS)
})

/** CometPlayer's days left: fine by default (nothing refreshes by itself), inside the window, or expired. */
const cometPlayerDays = (scenario: string): number => {
  if (scenario.startsWith('apps-expired')) return -1
  if (scenario === 'apps-due') return 1

  return 6
}

const seed = (scenario: string): FakeInstalledApp[] => {
  if (scenario === 'no-apps') return []

  const customSideStore = scenario === 'sidestore-custom'
  const expiredMixedTeams = scenario === 'apps-expired-two-teams'
  const mixedTeams = expiredMixedTeams || scenario === 'apps-updates-two-teams'
  const liveContainerTeam = mixedTeams ? OTHER_TEAM : TEAM
  const sideStoreBundleId = customSideStore
    ? 'dev.signet.my-store'
    : `com.SideStore.SideStore.${TEAM}`
  const sideStoreCustomize = customSideStore
    ? { bundleId: sideStoreBundleId, displayName: 'My SideStore' }
    : undefined

  return [
    {
      bundleId: sideStoreBundleId,
      name: sideStoreCustomize?.displayName ?? 'SideStore',
      version: '0.7.0-20260911.328+6032424a',
      releaseVersion: '0.7.0-alpha',
      teamId: TEAM,
      expiresAt: inDays(5),
      record: {
        ...record(
          sideStoreBundleId,
          'com.SideStore.SideStore',
          sideStoreCustomize?.displayName ?? 'SideStore',
          '0.7.0-20260911.328+6032424a',
          {
            kind: 'catalog',
            appId: 'sidestore',
            channel: 'stable',
            releaseVersion: '0.7.0-alpha'
          }
        ),
        ...(sideStoreCustomize ? { customize: sideStoreCustomize } : {})
      },
      marker: {
        originalBundleId: 'com.SideStore.SideStore',
        origin: {
          kind: 'catalog',
          appId: 'sidestore',
          channel: 'stable',
          releaseVersion: '0.7.0-alpha'
        },
        certificateSerial: CERTIFICATE,
        ...(sideStoreCustomize ? { customize: sideStoreCustomize } : {})
      }
    },
    {
      bundleId: `app.signet.demo.cometplayer.${TEAM}`,
      name: 'CometPlayer',
      version: '2.4.1',
      teamId: TEAM,
      ...(scenario === 'apps-profile-gone'
        ? { profileGone: true as const }
        : { expiresAt: inDays(cometPlayerDays(scenario)) }),
      record: record(
        `app.signet.demo.cometplayer.${TEAM}`,
        'app.signet.demo.cometplayer',
        'CometPlayer',
        '2.4.1',
        {
          kind: 'file',
          name: 'CometPlayer.ipa'
        }
      )
    },
    {
      bundleId: `com.kdt.livecontainer.beta.${liveContainerTeam}`,
      name: 'LiveContainer - BETA NOT MEANT FOR USE YET',
      version: '2.1.0',
      teamId: liveContainerTeam,
      expiresAt: expiredMixedTeams ? inDays(-1) : inDays(4),
      record: record(
        `com.kdt.livecontainer.beta.${liveContainerTeam}`,
        'com.kdt.livecontainer.beta',
        'LiveContainer - BETA NOT MEANT FOR USE YET',
        '2.1.0',
        {
          kind: 'url',
          url: 'https://example.com/com.kdt.livecontainer.beta/2.1.0/LiveContainer.ipa'
        },
        liveContainerTeam
      ),
      marker: {
        originalBundleId: 'com.kdt.livecontainer.beta',
        origin: {
          kind: 'url',
          url: 'https://example.com/com.kdt.livecontainer.beta/2.1.0/LiveContainer.ipa'
        },
        certificateSerial: CERTIFICATE
      }
    },
    // Installed by Signet on another computer: marked, but no copy kept here.
    {
      bundleId: `com.stik.stikdebug.${TEAM}`,
      name: 'StikDebug',
      version: '3.1.15',
      teamId: TEAM,
      expiresAt: inDays(7),
      marker: {
        originalBundleId: 'com.stik.stikdebug',
        origin: { kind: 'catalog', appId: 'stikdebug', channel: 'stable' },
        certificateSerial: CERTIFICATE
      }
    },
    {
      bundleId: `com.example.mygame.${TEAM}`,
      name: 'MyGame',
      version: '1.4.2',
      teamId: TEAM,
      expiresAt: inDays(8),
      marker: {
        originalBundleId: 'com.example.mygame',
        origin: { kind: 'file', name: 'MyGame.ipa' },
        certificateSerial: CERTIFICATE
      }
    },
    {
      bundleId: 'com.rileytestut.Delta',
      name: 'Delta',
      version: '1.6',
      teamId: TEAM,
      expiresAt: inDays(3)
    }
  ]
}

export const createFakeInstalled = (
  scenario: string,
  /** Apple's answer to the refresh plan (it asks for the team's certificates). */
  appleAnswer: () => Promise<void> = async () => undefined,
  /** The session-expired scenario also makes the run's account step sign in again, as the Engine would. */
  expireSession: (accountId: string) => void = () => undefined
): Pick<
  Engine,
  'installedApps' | 'removeApp' | 'installedSource' | 'refreshPlan'
> & {
  /** After a run: the apps it refreshed get a new profile (7 more days). */
  readonly refreshed: (bundleIds: readonly string[]) => void
  /** After a run: an app updated from a fake source link (`…/<original bundle id>/<version>/…`) gets that version. */
  readonly updated: (urls: readonly string[]) => void
  /** After a run: a catalog app installed again gets 7 more days, and one updated (no fixed version) the catalog's version. */
  readonly reinstalled: (
    sources: readonly {
      readonly appId: string
      readonly channel?: 'stable' | 'nightly' | undefined
      readonly version?: string | undefined
    }[]
  ) => void
} => {
  let apps = seed(scenario)

  return {
    // The fake's teams aren't these ids: any team list stands for the account's.
    installedApps: async ({ teamIds }) =>
      (teamIds.length > 0 ? apps : [])
        .map((app) => ({ ...app }))
        .sort(
          (a, b) =>
            (a.expiresAt?.getTime() ?? 0) - (b.expiresAt?.getTime() ?? 0)
        ),
    removeApp: async ({ bundleId }) => {
      apps = apps.filter((app) => app.bundleId !== bundleId)
    },
    installedSource: async (_udid, bundleId) => {
      const app = apps.find((candidate) => candidate.bundleId === bundleId)

      if (!app?.record)
        throw new SignetError(ErrorCode.KeptIpaMissing, {
          message: 'no kept IPA',
          data: { bundleId }
        })

      return {
        kind: 'installed',
        file: bytesFileSource(`${app.name}.ipa`, new Uint8Array([0x50, 0x4b])),
        record: app.record
      }
    },
    // The fake team's certificate is always valid: a mark naming it is enough for a new profile, except for
    // SideStore, installed again so its own screen shows the new date (as the Engine does).
    refreshPlan: async ({ accountId, bundleIds }) => {
      await appleAnswer()
      if (scenario === 'apps-expired-plan-offline')
        throw new SignetError(ErrorCode.Offline)
      if (scenario === 'apps-expired-session-expired') {
        expireSession(accountId)
        throw new SignetError(ErrorCode.SessionExpired, {
          data: { needs: 'needs_password' }
        })
      }

      return bundleIds.map((bundleId) => {
        const marker = apps.find((app) => app.bundleId === bundleId)?.marker

        if (marker?.certificateSerial !== CERTIFICATE)
          return {
            bundleId,
            kind: 'reinstall' as const,
            reason: 'unmarked' as const
          }
        if (
          marker.origin.kind === 'catalog' &&
          SIDESTORE_CATALOG_IDS.includes(marker.origin.appId)
        )
          return {
            bundleId,
            kind: 'reinstall' as const,
            reason: 'sidestore' as const
          }

        return { bundleId, kind: 'profile' as const }
      })
    },
    refreshed: (bundleIds) => {
      apps = apps.map((app) =>
        bundleIds.includes(app.bundleId) ? withNewProfile(app) : app
      )
    },
    reinstalled: (sources) => {
      apps = apps.map((app) => {
        const origin = app.marker?.origin ?? app.record?.origin
        if (origin?.kind !== 'catalog') return app
        const source = sources.find(
          (candidate) => candidate.appId === origin.appId
        )
        if (!source) return app

        const catalogApp = fakeAppFor({
          kind: 'catalog',
          appId: source.appId,
          channel: source.channel ?? origin.channel
        })
        const release = {
          releaseVersion: catalogApp.releaseVersion ?? catalogApp.version,
          releaseSha256: fakeReleaseSha256(
            source.appId,
            source.channel ?? origin.channel ?? 'stable'
          )
        }
        const version =
          source.version === undefined
            ? catalogApp.version
            : (app.version ?? catalogApp.version)
        const marker =
          app.marker?.origin.kind === 'catalog'
            ? {
                ...app.marker,
                origin: { ...app.marker.origin, ...release }
              }
            : app.marker
        const recordOf =
          app.record?.origin.kind === 'catalog'
            ? {
                ...app.record,
                version,
                origin: { ...app.record.origin, ...release }
              }
            : app.record

        return {
          ...withNewProfile(app),
          version,
          releaseVersion: release.releaseVersion,
          ...(marker ? { marker } : {}),
          ...(recordOf ? { record: recordOf } : {})
        }
      })
    },
    updated: (urls) => {
      for (const url of urls) {
        const [, bundle, version] = new URL(url).pathname.split('/')

        apps = apps.map((app) =>
          app.record?.originalBundleId === bundle && version
            ? { ...withNewProfile(app), version }
            : app
        )
      }
    }
  }
}
