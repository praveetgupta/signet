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
 * A catalog app's update, compared by the checksum of the exact asset installed. The checksum covers Stable apps whose
 * bundle numbering does not match their release tag (PPSSPP) and moving Nightly tags; older marks without one fall
 * back to the release version they recorded, then to the bundle's own version.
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
  const newer = installedSha256
    ? release.sha256 !== installedSha256
    : installed !== undefined &&
      isNewerVersion(release.version, origin.releaseVersion ?? installed)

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
