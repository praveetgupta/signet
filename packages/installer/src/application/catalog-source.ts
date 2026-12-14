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

/** Whether the reviewed catalog entry says extension stripping would break core app functionality. */
export const extensionsRequiredFor = async (
  catalog: Catalog,
  source: AppSource,
  signal?: AbortSignal
): Promise<boolean> => {
  const appId = catalogAppIdOf(source)
  if (!appId) return false

  try {
    return (await catalog.app(appId, signal)).extensionsRequired === true
  } catch (error) {
    // A refresh of an app later removed from the catalog still uses its kept IPA; missing metadata only means
    // this stripping safeguard is unavailable, not that the app can no longer be refreshed.
    if (
      source.kind === 'installed' &&
      error instanceof SignetError &&
      error.code === ErrorCode.ReleaseSourceGone
    )
      return false
    throw error
  }
}
