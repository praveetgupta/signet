// GitHub release lookup through the REST API. Projects move and repositories disappear, so "gone" and "no such
// asset" are ordinary results the caller handles (by trying a mirror), not exceptions.

import { z } from 'zod'

import { matchesAssetName } from '@catalog/infrastructure/asset-name.ts'
import { findGithubAssetHtml } from '@catalog/infrastructure/github-html.ts'
import type {
  GithubLookup,
  GithubQuery,
  GithubRelease
} from '@catalog/infrastructure/types.ts'
import type { CatalogDeps } from '@catalog/types.ts'
import {
  compact,
  ErrorCode,
  type HttpResponse,
  isAbortError,
  readBody,
  SignetError,
  utf8Decode
} from '@signet/kernel'

const MAX_API_BYTES = 8 * 1024 * 1024
const SHA256_PREFIX = 'sha256:'

export const githubReleaseSchema = z.looseObject({
  tag_name: z.string(),
  published_at: z.string().nullable().optional(),
  assets: z.array(
    z.looseObject({
      name: z.string(),
      browser_download_url: z.url().startsWith('https://'),
      size: z.number().int().nonnegative(),
      /** "sha256:<hex>" (GitHub computes it for release assets). */
      digest: z.string().nullable().optional()
    })
  )
})

/** `releases/tags/<tag>`, or `releases/latest` when no tag is given. */
const releasePath = (tag: string | undefined): string =>
  tag ? `releases/tags/${encodeURIComponent(tag)}` : 'releases/latest'

const githubReleaseListSchema = z.array(githubReleaseSchema)

const releaseUrl = (deps: CatalogDeps, { repo, tag }: GithubQuery): string =>
  `${deps.config.githubApi}/repos/${repo}/${releasePath(tag)}`

// A tag pattern must look past parallel product lines and frequent nightlies, but one catalog lookup stays bounded.
const RELEASES_PER_PAGE = 30
const RELEASE_LIST_PAGE_LIMIT = 4

const releaseListUrl = (
  deps: CatalogDeps,
  repo: string,
  page: number
): string =>
  `${deps.config.githubApi}/repos/${repo}/releases?per_page=${RELEASES_PER_PAGE}&page=${page}`

const header = (response: HttpResponse, name: string): string | undefined =>
  Object.entries(response.headers).find(
    ([key]) => key.toLowerCase() === name
  )?.[1]

const isRateLimited = (response: HttpResponse): boolean =>
  response.status === 429 ||
  (response.status === 403 && header(response, 'x-ratelimit-remaining') === '0')

const discardBody = (response: HttpResponse): void => {
  void response.body.cancel().catch(() => undefined)
}

const githubBody = async (
  deps: CatalogDeps,
  url: string,
  repo: string,
  signal?: AbortSignal
): Promise<Uint8Array | undefined> => {
  const timeout = AbortSignal.timeout(deps.config.requestTimeoutMs)
  const response = await deps.http.request({
    method: 'GET',
    url,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Signet'
    },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  })
  if (response.status === 404) {
    discardBody(response)
    return undefined
  }
  if (isRateLimited(response)) {
    discardBody(response)
    throw new SignetError(ErrorCode.GithubRateLimited, {
      data: { repo }
    })
  }
  if (response.status !== 200) {
    discardBody(response)
    throw new SignetError(ErrorCode.CatalogUnavailable, {
      message: `GitHub answered HTTP ${response.status} for ${repo}`,
      data: { repo, status: response.status }
    })
  }

  return readBody(response, MAX_API_BYTES).catch((error: unknown) => {
    if (error instanceof RangeError)
      throw new SignetError(ErrorCode.CatalogUnavailable, {
        message: `GitHub answered more release metadata than Signet can read for ${repo}`,
        cause: error,
        data: { repo }
      })
    throw error
  })
}

const parseGithubBody = <T>(
  body: Uint8Array,
  repo: string,
  parse: (value: unknown) => T
): T => {
  let json: unknown
  try {
    json = JSON.parse(utf8Decode(body))
  } catch (error) {
    throw new SignetError(ErrorCode.CatalogUnavailable, {
      message: `GitHub answered unreadable release metadata for ${repo}`,
      cause: error,
      data: { repo }
    })
  }
  try {
    return parse(json)
  } catch (error) {
    throw new SignetError(ErrorCode.CatalogUnavailable, {
      message: `GitHub answered unexpected release metadata for ${repo}`,
      cause: error,
      data: { repo }
    })
  }
}

const fetchRelease = async (
  deps: CatalogDeps,
  query: GithubQuery,
  signal?: AbortSignal
): Promise<GithubRelease | undefined> => {
  if (query.tag || !query.tagPattern) {
    const body = await githubBody(
      deps,
      releaseUrl(deps, query),
      query.repo,
      signal
    )

    return body
      ? parseGithubBody(body, query.repo, (json) =>
          githubReleaseSchema.parse(json)
        )
      : undefined
  }

  for (let page = 1; page <= RELEASE_LIST_PAGE_LIMIT; page++) {
    const body = await githubBody(
      deps,
      releaseListUrl(deps, query.repo, page),
      query.repo,
      signal
    )
    if (!body) return undefined

    const releases = parseGithubBody(body, query.repo, (json) =>
      githubReleaseListSchema.parse(json)
    )
    const matching = releases.find((release) =>
      matchesAssetName(release.tag_name, query.tagPattern ?? '')
    )
    if (matching) return matching
    if (releases.length < RELEASES_PER_PAGE) return undefined
  }

  return undefined
}

const sha256Of = (digest: string | null | undefined): string | undefined =>
  digest?.startsWith(SHA256_PREFIX)
    ? digest.slice(SHA256_PREFIX.length).toLowerCase()
    : undefined

const canUseReleasePage = (
  error: unknown,
  signal: AbortSignal | undefined
): boolean => {
  if (signal?.aborted) return false
  if (isAbortError(error)) return true

  return (
    error instanceof SignetError &&
    (error.code === ErrorCode.Offline ||
      error.code === ErrorCode.GithubRateLimited ||
      error.code === ErrorCode.CatalogUnavailable)
  )
}

/** A lookup timeout is a catalog availability failure, not the user's cancellation. */
const lookupFailure = (
  error: unknown,
  query: GithubQuery,
  signal: AbortSignal | undefined
): unknown =>
  !signal?.aborted && isAbortError(error)
    ? new SignetError(ErrorCode.CatalogUnavailable, {
        message: `GitHub did not answer in time for ${query.repo}`,
        cause: error,
        data: { repo: query.repo }
      })
    : error

/** The strict release-page answer when the API failure is transient, or undefined when the caller keeps that failure. */
const releasePageFallback = async (
  deps: CatalogDeps,
  query: GithubQuery,
  error: unknown,
  signal: AbortSignal | undefined
): Promise<GithubLookup | undefined> => {
  if (!canUseReleasePage(error, signal)) return undefined
  try {
    const fallback = await findGithubAssetHtml(deps, query, signal)
    if (fallback.kind !== 'found') return undefined
    deps.logger.warn(
      'used the GitHub release page after the API could not answer',
      {
        repo: query.repo,
        asset: query.asset
      }
    )
    return fallback
  } catch (fallbackError) {
    if (signal?.aborted) throw fallbackError
    deps.logger.warn('GitHub release page fallback could not answer', {
      repo: query.repo,
      cause: fallbackError
    })
  }

  return undefined
}

export const findGithubAsset = async (
  deps: CatalogDeps,
  query: GithubQuery,
  signal?: AbortSignal
): Promise<GithubLookup> => {
  let release: GithubRelease | undefined
  try {
    release = await fetchRelease(deps, query, signal)
  } catch (error) {
    const fallback = await releasePageFallback(deps, query, error, signal)
    if (fallback) return fallback
    throw lookupFailure(error, query, signal)
  }
  if (!release) return { kind: 'gone' }
  const asset = release.assets.find((candidate) =>
    matchesAssetName(candidate.name, query.asset)
  )
  if (!asset) return { kind: 'no-asset', version: release.tag_name }
  const sha256 = sha256Of(asset.digest)

  return {
    kind: 'found',
    asset: compact({
      version: release.tag_name,
      url: asset.browser_download_url,
      name: asset.name,
      size: asset.size,
      sha256,
      checksumSource: sha256 ? ('github-api' as const) : undefined,
      publishedAt: release.published_at
        ? new Date(release.published_at)
        : undefined
    })
  }
}
