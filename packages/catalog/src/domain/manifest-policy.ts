// Trust boundary for the remotely updated catalog manifest.
//
// The remote file may repair release locations inside upstream repositories Signet already trusts (a moved tag,
// a renamed asset, another mirror of the same project). It may not add apps, move an app to a different project,
// change what kind of install an app is, or invent a direct-download location. Otherwise a write to the manifest
// would become a remote app-installation primitive that bypasses the review an app release receives.
import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import { normaliseIconUrl } from '@catalog/domain/icon.ts'
import type {
  CatalogApp,
  Channel,
  Manifest,
  Release,
  ReleaseLocation
} from '@catalog/domain/types.ts'

type TrustedApp = {
  readonly bundleId: string
  readonly kind: CatalogApp['kind']
  readonly license: CatalogApp['license']
  readonly githubRepos: ReadonlySet<string>
  readonly urls: ReadonlySet<string>
  /** A pinned channel has one file; every mirror of it must carry the same checksum. */
  readonly pinnedChecksums: ReadonlyMap<Channel, string>
}

const releaseLocations = (release: Release): readonly ReleaseLocation[] => [
  release,
  ...(release.mirrors ?? [])
]

const channelReleases = (
  app: CatalogApp
): readonly (readonly [Channel, Release])[] =>
  (
    [
      ['stable', app.channels.stable],
      ['nightly', app.channels.nightly]
    ] as const
  ).filter(
    (entry): entry is readonly [Channel, Release] => entry[1] !== undefined
  )

const trustedApp = (app: CatalogApp): TrustedApp => {
  const githubRepos = new Set<string>()
  const urls = new Set<string>()
  const pinnedChecksums = new Map<Channel, string>()

  for (const [channel, release] of channelReleases(app)) {
    for (const location of releaseLocations(release)) {
      if ('github' in location) githubRepos.add(location.github.repo)
      else urls.add(location.url)
      if (location.sha256 && !pinnedChecksums.has(channel))
        pinnedChecksums.set(channel, location.sha256)
    }
  }

  return {
    bundleId: app.bundleId,
    kind: app.kind,
    license: app.license,
    githubRepos: new Set([...githubRepos].map((repo) => repo.toLowerCase())),
    urls,
    pinnedChecksums
  }
}

const trustedApps = (baseline: Manifest): ReadonlyMap<string, TrustedApp> =>
  new Map(baseline.apps.map((app) => [app.id, trustedApp(app)]))

const checkLocation = (
  app: CatalogApp,
  trusted: TrustedApp,
  location: ReleaseLocation
): void => {
  if ('github' in location) {
    if (!trusted.githubRepos.has(location.github.repo.toLowerCase()))
      throw new Error(
        `remote catalog moves ${app.id} to untrusted repository ${location.github.repo}`
      )
    return
  }

  if (!trusted.urls.has(location.url))
    throw new Error(`remote catalog uses an untrusted URL for ${app.id}`)
}

const checkPinnedChecksum = (
  app: CatalogApp,
  trusted: TrustedApp,
  channel: Channel,
  location: ReleaseLocation
): void => {
  const pinned = trusted.pinnedChecksums.get(channel)
  if (pinned && location.sha256 !== pinned)
    throw new Error(`remote catalog changes the pinned file of ${app.id}`)
}

const checkIcon = (app: CatalogApp, trusted: TrustedApp): void => {
  if (!app.iconUrl) return
  // Icons are cosmetic, but a remotely chosen tracking host would still be a privacy primitive. Built-in
  // catalog artwork must stay inside the upstream GitHub repositories already trusted for that app's releases.
  const iconUrl = normaliseIconUrl(app.iconUrl)
  const icon = iconUrl ? new URL(iconUrl) : undefined
  const iconRepo =
    icon?.hostname.toLowerCase() === 'raw.githubusercontent.com'
      ? icon.pathname.split('/').slice(1, 3).join('/').toLowerCase()
      : undefined
  if (!iconRepo || !trusted.githubRepos.has(iconRepo))
    throw new Error(`remote catalog uses an untrusted icon host for ${app.id}`)
}

/**
 * Returns the remote manifest when every app and download location stays inside the built-in trust boundary.
 * Throws otherwise; callers fall back to the last trusted or built-in manifest.
 */
export const validateRemoteManifest = (
  remote: Manifest,
  baseline: Manifest = DEFAULT_MANIFEST
): Manifest => {
  const trusted = trustedApps(baseline)

  for (const app of remote.apps) {
    const baselineApp = trusted.get(app.id)
    if (!baselineApp)
      throw new Error(`remote catalog adds unreviewed app ${app.id}`)
    if (app.bundleId !== baselineApp.bundleId)
      throw new Error(`remote catalog changes the bundle ID of ${app.id}`)
    if (app.kind !== baselineApp.kind)
      throw new Error(`remote catalog changes the kind of ${app.id}`)
    if (app.license !== baselineApp.license)
      throw new Error(`remote catalog changes the license review of ${app.id}`)
    checkIcon(app, baselineApp)

    for (const [channel, release] of channelReleases(app)) {
      for (const location of releaseLocations(release)) {
        checkLocation(app, baselineApp, location)
        checkPinnedChecksum(app, baselineApp, channel, location)
      }
    }
  }

  return remote
}
