import type { AppUpdate } from '@ui/features/apps/types.ts'
import { isNewerVersion } from '@ui/features/apps/utils/is-newer-version.ts'
import type { CatalogRelease, InstalledApp } from '@ui/services/engine/types.ts'

const originalBundleIdOf = (app: InstalledApp): string | undefined =>
  app.record?.originalBundleId ?? app.marker?.originalBundleId

const installedSha256Of = (app: InstalledApp): string | undefined => {
  for (const origin of [app.marker?.origin, app.record?.origin])
    if (origin?.kind === 'catalog' && origin.releaseSha256)
      return origin.releaseSha256
  const trust = app.record?.trust

  return trust?.kind === 'catalog' ? trust.sha256 : undefined
}

/**
 * A catalog app's update. Stable uses the release version recorded at install time as its ordering boundary, so a
 * bundle's own numbering scheme (PPSSPP's, for example) cannot hide updates and a same-version or older asset cannot
 * masquerade as one. Moving Nightly tags and older marks without a release version still compare the exact asset's
 * checksum; without either, the bundle's own version is the last fallback.
 */
export const catalogUpdate = (
  app: InstalledApp,
  release: CatalogRelease | undefined
): AppUpdate | undefined => {
  const origin = app.marker?.origin ?? app.record?.origin
  const replaces = originalBundleIdOf(app)
  const installed = app.version

  if (!(origin?.kind === 'catalog' && release && replaces)) return undefined

  const installedSha256 = installedSha256Of(app)
  // A nightly moves without its version changing, and marks from before release versions need their checksum.
  // On Stable, though, a recorded version is the ordering boundary: an older build or a mutated asset with the
  // same version is not an update, even when its checksum differs.
  const currentVersion = origin.releaseVersion ?? installed
  const versionNewer =
    currentVersion !== undefined &&
    isNewerVersion(release.version, currentVersion)
  const checksumCounts =
    release.channel === 'nightly' || origin.releaseVersion === undefined
  const checksumNewer =
    checksumCounts &&
    installedSha256 !== undefined &&
    release.sha256 !== installedSha256
  const newer = checksumNewer || versionNewer

  if (!newer) return undefined

  return {
    version: release.version,
    downloadUrl: release.downloadUrl,
    replaces,
    catalog: {
      appId: origin.appId,
      channel: release.channel
    }
  }
}
