import type { InstalledApp } from '@ui/services/engine/types.ts'

/**
 * The version a person recognizes: the catalog release when its tag is meaningful, otherwise the bundle's own
 * version. Rolling tags named after their channel are not useful versions (`nightly` hides the real build).
 */
export const displayVersionOf = (
  app: Pick<InstalledApp, 'version' | 'releaseVersion'>
): string | undefined => {
  if (app.releaseVersion === 'stable' || app.releaseVersion === 'nightly')
    return app.version

  return app.releaseVersion ?? app.version
}
