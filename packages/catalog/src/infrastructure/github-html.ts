// Last-resort GitHub release lookup through the public release page when the REST API cannot answer at all. It is
// deliberately strict and only ever supplies the same repository's asset link and GitHub-displayed digest; malformed
// or changed markup makes the caller keep the original API failure rather than trusting a guess.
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

const decodePathPart = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const unavailable = (message: string, data: Record<string, unknown>) =>
  new SignetError(ErrorCode.CatalogUnavailable, { message, data })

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
  const body = await readBody(response, MAX_HTML_BYTES)
  if (response.status !== 200)
    throw unavailable(`GitHub release page answered HTTP ${response.status}`, {
      status: response.status
    })

  return utf8Decode(body)
}

const latestTag = (html: string): string => {
  const marker = 'releases/expanded_assets/'
  let position = 0
  for (;;) {
    const fragmentStart = html.indexOf('<include-fragment', position)
    if (fragmentStart === -1) break
    const fragmentEnd = html.indexOf('>', fragmentStart)
    if (fragmentEnd === -1) break
    const fragment = html.slice(fragmentStart, fragmentEnd)
    const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(fragment)
    const value = src?.[1] ?? src?.[2]
    const markerAt = value?.indexOf(marker) ?? -1
    if (value && markerAt !== -1)
      return decodePathPart(
        decodeEntities(value.slice(markerAt + marker.length))
      )
    position = fragmentEnd + 1
  }

  throw unavailable('GitHub release page did not name its assets', {})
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

const parseAssets = (
  html: string,
  query: GithubQuery,
  webOrigin: string
): GithubHtmlAsset[] => {
  const prefix = `/${query.repo.toLowerCase()}/releases/download/`
  const assets: GithubHtmlAsset[] = []
  for (const block of html.split('<li').slice(1)) {
    const link = firstAnchor(block)
    const label = link ? boldSpanText(link.inner) : undefined
    if (!link || label === undefined) continue
    const url = new URL(decodeEntities(link.href), webOrigin)
    if (
      url.origin !== webOrigin ||
      url.username ||
      url.password ||
      !url.pathname.toLowerCase().startsWith(prefix)
    )
      continue
    const name = decodeEntities(stripTags(label)).trim()
    if (!matchesAssetName(name, query.asset)) continue
    const digest = /sha256:([0-9a-f]{64})/i.exec(block)?.[1]
    assets.push(
      compact({
        name,
        url: url.toString(),
        sha256: digest?.toLowerCase()
      })
    )
  }

  return assets
}

const cancel = async (response: HttpResponse): Promise<void> => {
  await response.body.cancel().catch(() => {})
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
  const version =
    query.tag ??
    latestTag(
      await htmlText(deps, `${web}/${query.repo}/releases/latest`, signal)
    )
  const html = await htmlText(
    deps,
    `${web}/${query.repo}/releases/expanded_assets/${encodeURIComponent(version)}`,
    signal
  )
  const parsed = parseAssets(html, query, new URL(web).origin)
  const asset = parsed[0]
  if (!asset) return { kind: 'no-asset', version }
  const size = await exactSize(deps, asset.url, signal)
  const githubAsset: GithubAsset = compact({
    version,
    url: asset.url,
    name: asset.name,
    size,
    sha256: asset.sha256
  })

  return { kind: 'found', asset: githubAsset }
}
