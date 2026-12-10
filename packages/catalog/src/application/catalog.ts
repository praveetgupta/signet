// The catalog facade: which apps exist, which release to install, and downloading it safely.
import { downloadRelease } from '@catalog/application/download.ts'
import { createManifestSource } from '@catalog/application/manifest-source.ts'
import { resolveRelease } from '@catalog/application/resolve.ts'
import { createSources } from '@catalog/application/sources.ts'
import type {
  DownloadOptions,
  DownloadResult,
  Sources
} from '@catalog/application/types.ts'
import { resolveCatalogDeps } from '@catalog/deps.ts'
import { recommendedChannel } from '@catalog/domain/manifest.ts'
import type { ResolvedRelease } from '@catalog/domain/release.ts'
import type { CatalogApp, Channel, Manifest } from '@catalog/domain/types.ts'
import type { CatalogDepsInput } from '@catalog/types.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

export type {
  DownloadOptions,
  DownloadProgress,
  DownloadResult,
  SourcePreview,
  Sources
} from '@catalog/application/types.ts'

export type Catalog = {
  /** The remote manifest when reachable, otherwise the built-in one. */
  manifest(signal?: AbortSignal): Promise<Manifest>
  app(appId: string): Promise<CatalogApp>
  /** The channel to suggest for this iOS version. */
  recommendedChannel(appId: string, iosVersion?: string): Promise<Channel>
  /**
   * The release to download; tries mirrors when the primary source is unusable. Always carries a checksum. A
   * successful answer is reused briefly (`releaseTtlMs`) so planning and installing do not ask GitHub twice. With
   * `version`, that version's release where the channel tags releases by version (Refresh keeps the version).
   */
  resolve(
    appId: string,
    channel: Channel,
    signal?: AbortSignal,
    version?: string
  ): Promise<ResolvedRelease>
  download(
    release: ResolvedRelease,
    options?: DownloadOptions
  ): Promise<DownloadResult>
  /** App sources: the built-in ones and those the user added. */
  readonly sources: Sources
}

export const createCatalog = (input: CatalogDepsInput): Catalog => {
  const deps = resolveCatalogDeps(input)
  const manifest = createManifestSource(deps)
  const releases = new Map<
    string,
    { readonly expiresAt: number; readonly release: ResolvedRelease }
  >()
  const cachedResolve = (
    app: CatalogApp,
    channel: Channel,
    signal?: AbortSignal,
    version?: string
  ): Promise<ResolvedRelease> => {
    const key = JSON.stringify([app.id, channel, version ?? ''])
    const hit = releases.get(key)
    if (hit && hit.expiresAt > deps.clock.now().getTime())
      return Promise.resolve(hit.release)
    releases.delete(key)
    return resolveRelease(deps, app, channel, signal, version).then(
      (release) => {
        releases.set(key, {
          expiresAt: deps.clock.now().getTime() + deps.config.releaseTtlMs,
          release
        })
        return release
      }
    )
  }

  const app = async (appId: string): Promise<CatalogApp> => {
    const found = (await manifest()).apps.find(
      (candidate) => candidate.id === appId
    )
    if (!found)
      throw new SignetError(ErrorCode.CatalogUnavailable, {
        message: `unknown app ${appId}`,
        data: { appId }
      })
    return found
  }

  return {
    manifest,
    app,
    recommendedChannel: async (appId, iosVersion) =>
      recommendedChannel(await app(appId), iosVersion),
    resolve: async (appId, channel, signal, version) =>
      cachedResolve(await app(appId), channel, signal, version),
    download: (release, options) => downloadRelease(deps, release, options),
    sources: createSources(deps, manifest)
  }
}
