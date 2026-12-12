// The catalog facade: which apps exist, which release to install, and downloading it safely.
import { downloadRelease } from '@catalog/application/download.ts'
import { fetchIcon } from '@catalog/application/icon.ts'
import { createManifestSource } from '@catalog/application/manifest-source.ts'
import {
  readCachedRelease,
  writeCachedRelease
} from '@catalog/application/release-cache.ts'
import { resolveRelease } from '@catalog/application/resolve.ts'
import { createSources } from '@catalog/application/sources.ts'
import type {
  DownloadOptions,
  DownloadResult,
  Sources
} from '@catalog/application/types.ts'
import { resolveCatalogDeps } from '@catalog/deps.ts'
import { normaliseIconUrl } from '@catalog/domain/icon.ts'
import { recommendedChannel } from '@catalog/domain/manifest.ts'
import type { ResolvedRelease } from '@catalog/domain/release.ts'
import { isSupplementaryIconUrl } from '@catalog/domain/supplementary-artwork.ts'
import type { CatalogApp, Channel, Manifest } from '@catalog/domain/types.ts'
import type { CatalogDepsInput } from '@catalog/types.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

const canFallBack = (error: unknown): boolean =>
  error instanceof SignetError &&
  (error.code === ErrorCode.Offline ||
    error.code === ErrorCode.GithubRateLimited ||
    error.code === ErrorCode.CatalogUnavailable)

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
  app(appId: string, signal?: AbortSignal): Promise<CatalogApp>
  /** The channel to suggest for this iOS version. */
  recommendedChannel(
    appId: string,
    iosVersion?: string,
    signal?: AbortSignal
  ): Promise<Channel>
  /**
   * The release to download; tries mirrors when the primary source is unusable. Always carries a checksum. A
   * successful answer is reused briefly (`releaseTtlMs`) so planning and installing do not ask GitHub twice; when the
   * network or GitHub cannot answer, the last good answer is a bounded fallback whose checksum is still enforced. With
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
  /** A source app's validated raster icon as a data URL; `undefined` falls back to its letter tile. */
  icon(url: string, signal?: AbortSignal): Promise<string | undefined>
  /** App sources: the built-in ones and those the user added. */
  readonly sources: Sources
}

export const createCatalog = (input: CatalogDepsInput): Catalog => {
  const deps = resolveCatalogDeps(input)
  const manifest = createManifestSource(deps)
  const sources = createSources(deps, manifest)
  const releases = new Map<
    string,
    { readonly expiresAt: number; readonly release: ResolvedRelease }
  >()
  const cachedResolve = async (
    app: CatalogApp,
    channel: Channel,
    signal?: AbortSignal,
    version?: string
  ): Promise<ResolvedRelease> => {
    const key = JSON.stringify([app.id, channel, version ?? ''])
    const now = deps.clock.now().getTime()
    const hit = releases.get(key)
    if (hit && hit.expiresAt > now) return hit.release
    releases.delete(key)

    const saved = await readCachedRelease(deps, app.id, channel, version).catch(
      (error: unknown) => {
        deps.logger.warn('saved release answer could not be read', {
          appId: app.id,
          channel,
          cause: error
        })
        return undefined
      }
    )
    if (saved && now - saved.fetchedAt.getTime() < deps.config.releaseTtlMs) {
      releases.set(key, {
        expiresAt: saved.fetchedAt.getTime() + deps.config.releaseTtlMs,
        release: saved.release
      })
      return saved.release
    }

    try {
      const release = await resolveRelease(deps, app, channel, signal, version)
      const fetchedAt = deps.clock.now()
      releases.set(key, {
        expiresAt: fetchedAt.getTime() + deps.config.releaseTtlMs,
        release
      })
      try {
        await writeCachedRelease(deps, { fetchedAt, release }, channel, version)
      } catch (error) {
        deps.logger.warn('release answer could not be saved', {
          appId: app.id,
          channel,
          cause: error
        })
      }
      return release
    } catch (error) {
      if (
        saved &&
        canFallBack(error) &&
        now - saved.fetchedAt.getTime() < deps.config.releaseFallbackTtlMs
      ) {
        deps.logger.warn('using the last good release answer', {
          appId: app.id,
          channel,
          cause: error
        })
        return saved.release
      }
      throw error
    }
  }

  const app = async (
    appId: string,
    signal?: AbortSignal
  ): Promise<CatalogApp> => {
    const found = (await manifest(signal)).apps.find(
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
    recommendedChannel: async (appId, iosVersion, signal) =>
      recommendedChannel(await app(appId, signal), iosVersion),
    resolve: async (appId, channel, signal, version) =>
      cachedResolve(await app(appId, signal), channel, signal, version),
    download: (release, options) => downloadRelease(deps, release, options),
    icon: async (url, signal) => {
      const wanted = normaliseIconUrl(url)
      if (!wanted) return undefined
      const apps = (await manifest(signal)).apps
      const catalogIcon =
        apps.some(
          (entry) => entry.iconUrl && normaliseIconUrl(entry.iconUrl) === wanted
        ) || isSupplementaryIconUrl(apps, wanted)
      const sourceIcon =
        !catalogIcon &&
        (await sources.apps(signal)).some((source) =>
          source.apps.some(
            (entry) =>
              entry.iconUrl && normaliseIconUrl(entry.iconUrl) === wanted
          )
        )
      if (!catalogIcon && !sourceIcon) return undefined

      return fetchIcon(deps, wanted, signal)
    },
    sources
  }
}
