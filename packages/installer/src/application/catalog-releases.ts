// The latest release of a catalog app on each of its channels, for its details: version, the .ipa link, size and
// date. Each channel is looked up on its own (GitHub releases), so one that can't be read leaves the others.
import type { InstallerDeps } from '@installer/types.ts'
import type { Channel, ResolvedRelease } from '@signet/catalog'
import { compact, ErrorCode, isAbortError, SignetError } from '@signet/kernel'

export type CatalogRelease = {
  readonly channel: Channel
  readonly version: string
  readonly downloadUrl: string
  readonly sha256: string
  readonly size?: number
  readonly publishedAt?: Date
}

const CHANNELS: readonly Channel[] = ['stable', 'nightly']

const releaseOf = (release: ResolvedRelease): CatalogRelease =>
  compact({
    channel: release.channel,
    version: release.version,
    downloadUrl: release.url,
    sha256: release.sha256,
    size: release.size,
    publishedAt: release.publishedAt
  })

export const catalogReleases = async (
  deps: InstallerDeps,
  appId: string,
  onlyChannel?: Channel,
  signal?: AbortSignal
): Promise<CatalogRelease[]> => {
  const app = (await deps.catalog.manifest(signal)).apps.find(
    (candidate) => candidate.id === appId
  )
  const channels = CHANNELS.filter(
    (channel) => channel === onlyChannel || onlyChannel === undefined
  ).filter((channel) => app?.channels[channel])
  const releases: CatalogRelease[] = []
  const failures: unknown[] = []

  for (const channel of channels)
    try {
      releases.push(
        releaseOf(await deps.catalog.resolve(appId, channel, signal))
      )
    } catch (error) {
      if (signal?.aborted && isAbortError(error)) throw error
      // That channel can't be read now (offline, rate-limited): the details show the others.
      failures.push(error)
    }

  if (releases.length === 0 && failures.length > 0) {
    const rateLimited = failures.find(
      (error) =>
        error instanceof SignetError &&
        error.code === ErrorCode.GithubRateLimited
    )
    throw rateLimited ?? failures[0]
  }

  return releases
}
