// Last-resort GitHub release lookup through the public release page when the REST API cannot answer at all. It is
// deliberately strict and only ever supplies the same project's asset link and GitHub-displayed digest, following a
// repository rename only through GitHub's own release markup; malformed or changed markup makes the caller keep the
// original API failure rather than trusting a guess.
import { matchesAssetName } from '@catalog/infrastructure/asset-name.ts'
import type {
  GithubAsset,
  GithubHtmlAnchor,
  GithubHtmlAsset,
  GithubLookup,
  GithubQuery
} from '@catalog/infrastructure/types.ts'
import type { CatalogDeps } from '@catalog/types.ts'
import {
  compact,
  decodeUrlComponent,
  ErrorCode,
  type HttpResponse,
  readBody,
  SignetError,
  utf8Decode
} from '@signet/kernel'

const MAX_HTML_BYTES = 1024 * 1024

const header = (
  headers: Readonly<Record<string, string>>,
  name: string
): string | undefined =>
  Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]

const decodeEntities = (value: string): string =>
  value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (entity, code: string) => {
      const named: Record<string, string> = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'"
      }
      if (code in named) return named[code] ?? entity
      const radix = code.startsWith('#x') ? 16 : 10
      const text = code.startsWith('#x') ? code.slice(2) : code.slice(1)
      const point = Number.parseInt(text, radix)

      return point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : entity
    }
  )

const decodeUrlComponentOrSelf = (value: string): string =>
  decodeUrlComponent(value) ?? value

const unavailable = (message: string, data: Record<string, unknown>) =>
  new SignetError(ErrorCode.CatalogUnavailable, { message, data })

const cancel = async (response: HttpResponse): Promise<void> => {
  await response.body.cancel().catch(() => {})
}

const htmlText = async (
  deps: CatalogDeps,
  url: string,
  signal: AbortSignal | undefined
): Promise<string> => {
  const timeout = AbortSignal.timeout(deps.config.requestTimeoutMs)
  const response = await deps.http.request({
    method: 'GET',
    url,
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Signet'
    },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  })
  if (response.status !== 200) {
    await cancel(response)
    throw unavailable(`GitHub release page answered HTTP ${response.status}`, {
      status: response.status
    })
  }
  const body = await readBody(response, MAX_HTML_BYTES)

  return utf8Decode(body)
}

const expandedAssetsLocation = (
  value: string,
  webOrigin: string
): readonly [string, string] => {
  let url: URL
  try {
    url = new URL(decodeEntities(value), webOrigin)
  } catch {
    throw unavailable('GitHub release page named its assets incorrectly', {})
  }
  const parts = url.pathname.split('/')
  const owner = parts[1]
  const repo = parts[2]
  const tag = parts[5]
  if (
    url.origin !== webOrigin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    parts.length !== 6 ||
    !owner ||
    !repo ||
    parts[3] !== 'releases' ||
    parts[4] !== 'expanded_assets' ||
    !tag
  )
    throw unavailable('GitHub release page named its assets incorrectly', {})

  return [
    `${decodeUrlComponentOrSelf(owner)}/${decodeUrlComponentOrSelf(repo)}`,
    decodeUrlComponentOrSelf(tag)
  ]
}

/** Every release's expanded-assets location in the order GitHub's releases page shows them. */
const releaseFragmentLocations = (
  html: string,
  webOrigin: string
): readonly (readonly [string, string])[] => {
  const marker = '/releases/expanded_assets/'
  const locations: (readonly [string, string])[] = []
  let position = 0
  for (;;) {
    const fragmentStart = html.indexOf('<include-fragment', position)
    if (fragmentStart === -1) break
    const fragmentEnd = html.indexOf('>', fragmentStart)
    if (fragmentEnd === -1) break
    const fragment = html.slice(fragmentStart, fragmentEnd)
    const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(fragment)
    const value = src?.[1] ?? src?.[2]
    if (value?.includes(marker))
      locations.push(expandedAssetsLocation(value, webOrigin))
    position = fragmentEnd + 1
  }
  if (locations.length === 0)
    throw unavailable('GitHub release page did not name its assets', {})

  return locations
}

const oneReleaseRepository = (
  locations: readonly (readonly [string, string])[]
): string => {
  const repo = locations[0]?.[0]
  if (!repo)
    throw unavailable('GitHub release page did not name its assets', {})
  if (
    locations.some(
      ([candidate]) => candidate.toLowerCase() !== repo.toLowerCase()
    )
  )
    throw unavailable('GitHub release page named more than one repository', {})

  return repo
}

const locateRelease = async (
  deps: CatalogDeps,
  query: GithubQuery,
  web: string,
  webOrigin: string,
  signal: AbortSignal | undefined
): Promise<readonly [string, string]> => {
  if (query.tag) return [query.repo, query.tag]

  const page = query.tagPattern
    ? `${web}/${query.repo}/releases`
    : `${web}/${query.repo}/releases/latest`
  const locations = releaseFragmentLocations(
    await htmlText(deps, page, signal),
    webOrigin
  )
  oneReleaseRepository(locations)
  if (!query.tagPattern) {
    const first = locations[0]
    if (!first)
      throw unavailable('GitHub release page did not name its assets', {})

    return first
  }

  const located = locations.find(([, tag]) =>
    matchesAssetName(tag, query.tagPattern ?? '')
  )
  if (!located)
    throw unavailable(
      'GitHub releases page had no release with a matching tag',
      {
        tagPattern: query.tagPattern
      }
    )

  return located
}

const stripTags = (value: string): string => {
  let out = ''
  let inside = false
  for (const character of value) {
    if (character === '<') inside = true
    else if (character === '>') inside = false
    else if (!inside) out += character
  }

  return out
}

/** Small enough markup parsing for GitHub's asset rows, without a DOM dependency or a backtracking HTML regex. */
const firstAnchor = (block: string): GithubHtmlAnchor | undefined => {
  const start = /<a[\s>]/.exec(block)?.index
  if (start === undefined) return undefined
  const openEnd = block.indexOf('>', start)
  if (openEnd === -1) return undefined
  const openTag = block.slice(start, openEnd + 1)
  const href = /\shref="([^"]*)"/.exec(openTag)?.[1]
  const close = block.indexOf('</a>', openEnd)
  if (!href || close === -1) return undefined

  return { href, inner: block.slice(openEnd + 1, close) }
}

const boldSpanText = (inner: string): string | undefined => {
  let position = 0
  for (;;) {
    const start = inner.indexOf('<span', position)
    if (start === -1) return undefined
    const openEnd = inner.indexOf('>', start)
    if (openEnd === -1) return undefined
    const openTag = inner.slice(start, openEnd + 1)
    const close = inner.indexOf('</span>', openEnd)
    if (close === -1) return undefined
    if (openTag.includes('text-bold')) return inner.slice(openEnd + 1, close)
    position = openEnd + 1
  }
}

const releaseDownload = (
  href: string,
  webOrigin: string,
  version: string
): readonly [string, string, string] | undefined => {
  let url: URL
  try {
    url = new URL(decodeEntities(href), webOrigin)
  } catch {
    return undefined
  }
  const parts = url.pathname.split('/')
  const owner = parts[1]
  const repo = parts[2]
  const tag = parts[5]
  const name = parts[6]
  if (
    url.origin !== webOrigin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    parts.length !== 7 ||
    !owner ||
    !repo ||
    parts[3] !== 'releases' ||
    parts[4] !== 'download' ||
    !tag ||
    decodeUrlComponentOrSelf(tag) !== version ||
    !name
  )
    return undefined

  return [
    `${decodeUrlComponentOrSelf(owner)}/${decodeUrlComponentOrSelf(repo)}`,
    url.toString(),
    decodeUrlComponentOrSelf(name)
  ]
}

/** The one repository every download link in this release fragment belongs to, when the fragment has assets. */
const releaseRepo = (
  html: string,
  webOrigin: string,
  version: string
): string | undefined => {
  const repos = new Set<string>()
  for (const block of html.split('<li').slice(1)) {
    const link = firstAnchor(block)
    if (!link) continue
    const download = releaseDownload(link.href, webOrigin, version)
    if (download) repos.add(download[0].toLowerCase())
  }
  if (repos.size === 0) return undefined
  const repo = [...repos][0]
  if (repos.size !== 1 || !repo)
    throw unavailable(
      'GitHub release assets named more than one repository',
      {}
    )

  return repo
}

const parseAssets = (
  html: string,
  query: GithubQuery,
  repo: string,
  version: string,
  webOrigin: string
): GithubHtmlAsset[] => {
  const expectedRepo = repo.toLowerCase()
  const assets: GithubHtmlAsset[] = []
  for (const block of html.split('<li').slice(1)) {
    const link = firstAnchor(block)
    const label = link ? boldSpanText(link.inner) : undefined
    if (!link || label === undefined) continue
    const download = releaseDownload(link.href, webOrigin, version)
    if (!download || download[0].toLowerCase() !== expectedRepo) continue
    const fileName = download[2]
    if (!matchesAssetName(fileName, query.asset)) continue
    const name = decodeEntities(stripTags(label)).trim()
    if (name !== fileName) continue
    const digest = /sha256:([0-9a-f]{64})/i.exec(block)?.[1]
    assets.push(
      compact({
        name,
        url: download[1],
        sha256: digest?.toLowerCase()
      })
    )
  }

  return assets
}

/** Exact bytes are not in the HTML (only a rounded display size), so ask the asset URL with HEAD when it answers. */
const exactSize = async (
  deps: CatalogDeps,
  url: string,
  signal: AbortSignal | undefined
): Promise<number | undefined> => {
  const timeout = AbortSignal.timeout(deps.config.requestTimeoutMs)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    const response = await deps.http.request({
      method: 'HEAD',
      url,
      headers: { 'User-Agent': 'Signet' },
      signal: combined
    })
    await cancel(response)
    if (response.status !== 200) return undefined
    const size = Number(header(response.headers, 'content-length'))

    return Number.isSafeInteger(size) && size >= 0 ? size : undefined
  } catch (error) {
    if (signal?.aborted) throw signal.reason ?? error
    return undefined
  }
}

/** Looks up one asset from GitHub's public release markup. Throws `CatalogUnavailable` when the markup is unusable. */
export const findGithubAssetHtml = async (
  deps: CatalogDeps,
  query: GithubQuery,
  signal?: AbortSignal
): Promise<GithubLookup> => {
  const web = deps.config.githubWeb.replace(/\/$/, '')
  const webOrigin = new URL(web).origin
  const located = await locateRelease(deps, query, web, webOrigin, signal)
  let repo = located[0]
  const version = located[1]
  const html = await htmlText(
    deps,
    `${web}/${repo}/releases/expanded_assets/${encodeURIComponent(version)}`,
    signal
  )
  const markupRepo = releaseRepo(html, webOrigin, version)
  if (markupRepo) {
    if (query.tag) repo = markupRepo
    else if (markupRepo.toLowerCase() !== repo.toLowerCase())
      throw unavailable('GitHub release assets named another repository', {})
  }
  const parsed = parseAssets(html, query, repo, version, webOrigin)
  const asset = parsed[0]
  if (!asset) return { kind: 'no-asset', version }
  const size = await exactSize(deps, asset.url, signal)
  const githubAsset: GithubAsset = compact({
    version,
    url: asset.url,
    name: asset.name,
    size,
    sha256: asset.sha256,
    checksumSource: asset.sha256 ? ('github-html' as const) : undefined
  })

  return { kind: 'found', asset: githubAsset }
}
