// Trust boundary for the remotely updated catalog manifest.
//
// The remote file may repair release locations inside upstream repositories Signet already trusts (a moved tag,
// a renamed asset, another mirror of the same project). It may not add apps, move an app to a different project,
// change what kind of install an app is or its reviewed install capabilities, or invent a direct-download location. Otherwise a write to the manifest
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
  readonly name: string
  readonly bundleId: string
  readonly kind: CatalogApp['kind']
  readonly license: CatalogApp['license']
  readonly extensionsRequired: CatalogApp['extensionsRequired']
  readonly increasedMemoryLimit: CatalogApp['increasedMemoryLimit']
  readonly channels: ReadonlySet<Channel>
  readonly githubRepos: ReadonlySet<string>
  readonly urls: ReadonlySet<string>
  /** Version metadata belongs to the reviewed file at one exact URL; it is not remotely editable either. */
  readonly urlVersions: ReadonlyMap<string, string | undefined>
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
  const urlVersions = new Map<string, string | undefined>()
  const pinnedChecksums = new Map<Channel, string>()

  for (const [channel, release] of channelReleases(app)) {
    for (const location of releaseLocations(release)) {
      if ('github' in location) githubRepos.add(location.github.repo)
      else {
        urls.add(location.url)
        urlVersions.set(location.url, location.version)
      }
      if (location.sha256 && !pinnedChecksums.has(channel))
        pinnedChecksums.set(channel, location.sha256)
    }
  }

  return {
    name: app.name,
    bundleId: app.bundleId,
    kind: app.kind,
    license: app.license,
    extensionsRequired: app.extensionsRequired,
    increasedMemoryLimit: app.increasedMemoryLimit,
    channels: new Set(channelReleases(app).map(([channel]) => channel)),
    githubRepos: new Set([...githubRepos].map((repo) => repo.toLowerCase())),
    urls,
    urlVersions,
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
  if (trusted.urlVersions.get(location.url) !== location.version)
    throw new Error(`remote catalog changes the version metadata of ${app.id}`)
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

/** The GitHub repository a raw file or release-asset icon belongs to; any other shape is not repository artwork. */
const githubIconRepo = (icon: URL): string | undefined => {
  const host = icon.hostname.toLowerCase()
  const parts = icon.pathname.split('/').filter(Boolean)
  const [owner, repo] = parts
  if (!owner || !repo) return undefined

  if (host === 'raw.githubusercontent.com')
    return `${owner}/${repo}`.toLowerCase()
  if (host !== 'github.com') return undefined

  const taggedAsset =
    parts.length === 6 && parts[2] === 'releases' && parts[3] === 'download'
  const latestAsset =
    parts.length === 6 &&
    parts[2] === 'releases' &&
    parts[3] === 'latest' &&
    parts[4] === 'download'

  return taggedAsset || latestAsset
    ? `${owner}/${repo}`.toLowerCase()
    : undefined
}

const checkIcon = (app: CatalogApp, trusted: TrustedApp): void => {
  if (!app.iconUrl) return
  // Icons are cosmetic, but a remotely chosen tracking host would still be a privacy primitive. Built-in
  // catalog artwork must stay inside the upstream GitHub repositories already trusted for that app's releases;
  // release assets are inside that same boundary because release downloads already depend on them.
  const iconUrl = normaliseIconUrl(app.iconUrl)
  const icon = iconUrl ? new URL(iconUrl) : undefined
  const iconRepo = icon ? githubIconRepo(icon) : undefined
  if (!iconRepo || !trusted.githubRepos.has(iconRepo))
    throw new Error(`remote catalog uses an untrusted icon host for ${app.id}`)
  if (icon?.hostname.toLowerCase() === 'raw.githubusercontent.com') {
    const ref = icon.pathname.split('/').filter(Boolean)[2] ?? ''
    if (!/^[0-9a-f]{40}$/.test(ref))
      throw new Error(
        `remote catalog uses a mutable icon reference for ${app.id}`
      )
  }
}

const checkIdentity = (app: CatalogApp, trusted: TrustedApp): void => {
  if (app.name !== trusted.name)
    throw new Error(`remote catalog changes the name of ${app.id}`)
  if (app.bundleId !== trusted.bundleId)
    throw new Error(`remote catalog changes the bundle ID of ${app.id}`)
  if (app.kind !== trusted.kind)
    throw new Error(`remote catalog changes the kind of ${app.id}`)
  if (app.license !== trusted.license)
    throw new Error(`remote catalog changes the license review of ${app.id}`)
  if (app.extensionsRequired !== trusted.extensionsRequired)
    throw new Error(
      `remote catalog changes extension stripping review of ${app.id}`
    )
  if (app.increasedMemoryLimit !== trusted.increasedMemoryLimit)
    throw new Error(
      `remote catalog changes memory capability review of ${app.id}`
    )
  const channels = channelReleases(app).map(([channel]) => channel)
  if (
    channels.length !== trusted.channels.size ||
    channels.some((channel) => !trusted.channels.has(channel))
  )
    throw new Error(`remote catalog changes the channels of ${app.id}`)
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
    checkIdentity(app, baselineApp)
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
