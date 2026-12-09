// Trust boundary for the remotely updated catalog manifest.
//
// The remote file may repair release locations inside upstream repositories Signet already trusts (a moved tag,
// a renamed asset, another mirror of the same project). It may not add apps, move an app to a different project,
// change what kind of install an app is, or invent a direct-download location. Otherwise a write to the manifest
// would become a remote app-installation primitive that bypasses the review an app release receives.
import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import type {
  CatalogApp,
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
}

const releaseLocations = (release: Release): readonly ReleaseLocation[] => [
  release,
  ...(release.mirrors ?? [])
]

const channelReleases = (app: CatalogApp): readonly Release[] =>
  [app.channels.stable, app.channels.nightly].filter(
    (release): release is Release => release !== undefined
  )

const trustedApp = (app: CatalogApp): TrustedApp => {
  const githubRepos = new Set<string>()
  const urls = new Set<string>()

  for (const release of channelReleases(app)) {
    for (const location of releaseLocations(release)) {
      if ('github' in location) githubRepos.add(location.github.repo)
      else urls.add(location.url)
    }
  }

  return {
    bundleId: app.bundleId,
    kind: app.kind,
    license: app.license,
    githubRepos,
    urls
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
    if (!trusted.githubRepos.has(location.github.repo))
      throw new Error(
        `remote catalog moves ${app.id} to untrusted repository ${location.github.repo}`
      )
    return
  }

  if (!trusted.urls.has(location.url))
    throw new Error(`remote catalog uses an untrusted URL for ${app.id}`)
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

    for (const release of channelReleases(app)) {
      for (const location of releaseLocations(release))
        checkLocation(app, baselineApp, location)
    }
  }

  return remote
}
