import type {
  CatalogApp,
  InstalledApp,
  SourceApp,
  SourceApps
} from '@ui/services/engine/types.ts'

type AppArtwork = {
  readonly iconUrl?: string | undefined
  readonly tint?: string | undefined
}

const artworkOf = (
  app:
    | Pick<CatalogApp, 'iconUrl' | 'tint'>
    | Pick<SourceApp, 'iconUrl' | 'tint'>
): AppArtwork => ({
  ...(app.iconUrl ? { iconUrl: app.iconUrl } : {}),
  ...(app.tint ? { tint: app.tint } : {})
})

/** The bundle identity Signet installed or, without its mark, the identity before sideload renaming. */
const originalBundleId = (app: InstalledApp): string => {
  const marked = app.record?.originalBundleId ?? app.marker?.originalBundleId
  if (marked) return marked
  const suffix = `.${app.teamId}`

  return app.bundleId.endsWith(suffix)
    ? app.bundleId.slice(0, -suffix.length)
    : app.bundleId
}

const sourceAppOf = (
  sources: readonly SourceApps[],
  matches: (app: SourceApp) => boolean
): SourceApp | undefined => {
  for (const source of sources) {
    const app = source.apps.find(matches)
    if (app) return app
  }

  return undefined
}

/**
 * The official/catalog or source artwork belonging to an installed app. Its remembered origin wins (two catalog
 * apps can share LiveContainer's bundle id); without one, the original bundle identity is matched conservatively.
 * Unknown or custom apps simply return no artwork and keep the letter tile.
 */
export const appArtwork = (
  app: InstalledApp,
  catalogApps: readonly CatalogApp[],
  sources: readonly SourceApps[]
): AppArtwork => {
  const original = originalBundleId(app)
  const origin = app.record?.origin ?? app.marker?.origin

  if (origin?.kind === 'catalog') {
    const catalog = catalogApps.find(
      (candidate) => candidate.id === origin.appId
    )
    if (catalog) return artworkOf(catalog)
  }

  if (origin?.kind === 'url') {
    const sourceApp = sourceAppOf(sources, (candidate) =>
      candidate.versions.some((version) => version.downloadUrl === origin.url)
    )
    if (sourceApp) return artworkOf(sourceApp)
  }

  const catalogMatches = catalogApps.filter(
    (candidate) => candidate.bundleId === original
  )
  const [catalog] = catalogMatches
  const sameCatalogArtwork = catalogMatches.every(
    (candidate) =>
      candidate.iconUrl === catalog?.iconUrl && candidate.tint === catalog?.tint
  )
  if (catalog && sameCatalogArtwork) return artworkOf(catalog)

  const sourceApp = sourceAppOf(
    sources,
    (candidate) => candidate.bundleId === original
  )

  return sourceApp ? artworkOf(sourceApp) : {}
}
