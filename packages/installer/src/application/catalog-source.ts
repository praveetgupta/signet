// Catalog facts attached to an install source, including a refresh of an app first installed from the catalog.
import type { AppSource } from '@installer/domain/types.ts'
import type { Catalog } from '@signet/catalog'
import { ErrorCode, SignetError } from '@signet/kernel'

/** The catalog app a source is, or was first installed from (a refresh of SideStore is still SideStore). */
export const catalogAppIdOf = (source: AppSource): string | undefined => {
  if (source.kind === 'catalog') return source.appId
  if (source.kind === 'installed' && source.record.origin.kind === 'catalog')
    return source.record.origin.appId

  return undefined
}

export type CatalogReviewFacts = {
  readonly extensionsRequired: boolean
  readonly increasedMemoryLimit: boolean
}

/** The install behavior facts frozen into the reviewed catalog entry. */
export const catalogReviewFactsFor = async (
  catalog: Catalog,
  source: AppSource,
  signal?: AbortSignal
): Promise<CatalogReviewFacts> => {
  const appId = catalogAppIdOf(source)
  if (!appId) return { extensionsRequired: false, increasedMemoryLimit: false }

  try {
    const app = await catalog.app(appId, signal)

    return {
      extensionsRequired: app.extensionsRequired === true,
      increasedMemoryLimit: app.increasedMemoryLimit === true
    }
  } catch (error) {
    // A refresh of an app later removed from the catalog still uses its kept IPA; missing metadata only means
    // these review safeguards are unavailable, not that the app can no longer be refreshed.
    if (
      source.kind === 'installed' &&
      error instanceof SignetError &&
      error.code === ErrorCode.ReleaseSourceGone
    )
      return { extensionsRequired: false, increasedMemoryLimit: false }
    throw error
  }
}
