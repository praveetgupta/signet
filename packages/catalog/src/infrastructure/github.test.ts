import { describe, expect, it } from 'vitest'

import { resolveCatalogDeps } from '@catalog/deps.ts'
import { githubLocationSchema } from '@catalog/domain/manifest.ts'
import type { DownloadStore } from '@catalog/domain/ports/download-store.ts'
import { findGithubAsset } from '@catalog/infrastructure/github.ts'
import {
  ErrorCode,
  type HttpRequest,
  type HttpResponse,
  utf8Encode
} from '@signet/kernel'

const respond = (
  status: number,
  body: string,
  headers: Record<string, string> = {}
): HttpResponse => ({
  status,
  headers,
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(utf8Encode(body))
      controller.close()
    }
  })
})

const respondWithBrokenBody = (
  status: number,
  headers: Record<string, string> = {}
): HttpResponse => ({
  status,
  headers,
  body: new ReadableStream({
    start: (controller) => {
      controller.error(new Error('response body failed'))
    }
  })
})

const store = (): DownloadStore => ({
  get: async () => undefined,
  put: async () => {
    throw new Error('unused')
  },
  partial: async () => undefined,
  putPartial: async () => {},
  completePartial: async () => {
    throw new Error('unused')
  },
  deletePartial: async () => {},
  delete: async () => {}
})

const asset = (tag: string, name: string, digest?: string) => ({
  name,
  browser_download_url: `https://github.com/bitwarden/ios/releases/download/${tag}/${name}`,
  size: 100,
  ...(digest ? { digest: `sha256:${digest}` } : {})
})

const release = (
  tag: string,
  assets: readonly ReturnType<typeof asset>[],
  publishedAt: string
) => ({
  tag_name: tag,
  published_at: publishedAt,
  assets
})

const releaseList = (entries: readonly ReturnType<typeof release>[]) =>
  JSON.stringify(entries)

const passwordManagerRelease = release(
  'v2026.12.0-bwpm',
  [asset('v2026.12.0-bwpm', 'com.8bit.bitwarden-2026.12.0.ipa.zip')],
  '2026-12-09T00:00:00Z'
)

const authenticatorRelease = (name: string, digest?: string) =>
  release(
    'v2026.12.0-bwa',
    [asset('v2026.12.0-bwa', name, digest)],
    '2026-12-08T00:00:00Z'
  )

const catalogDeps = (body: string) => {
  const requested: string[] = []
  const deps = resolveCatalogDeps({
    store: store(),
    http: {
      request: async (request: HttpRequest) => {
        requested.push(request.url)
        return respond(200, body)
      }
    }
  })

  return { deps, requested }
}

const query = {
  repo: 'bitwarden/ios',
  tagPattern: 'v*-bwa',
  asset: 'com.bitwarden.authenticator-*.ipa.zip'
}

describe('findGithubAsset tag patterns', () => {
  it('follows the newest release whose tag fits the pattern, past another product line', async () => {
    const digest = 'a'.repeat(64)
    const assetName = 'com.bitwarden.authenticator-2026.12.0.ipa.zip'
    const { deps, requested } = catalogDeps(
      releaseList([
        passwordManagerRelease,
        authenticatorRelease(assetName, digest)
      ])
    )

    const lookup = await findGithubAsset(deps, query)

    expect(lookup).toEqual({
      kind: 'found',
      asset: {
        version: 'v2026.12.0-bwa',
        url: `https://github.com/bitwarden/ios/releases/download/v2026.12.0-bwa/${assetName}`,
        name: assetName,
        size: 100,
        sha256: digest,
        checksumSource: 'github-api',
        publishedAt: new Date('2026-12-08T00:00:00Z')
      }
    })
    expect(requested).toEqual([
      'https://api.github.com/repos/bitwarden/ios/releases?per_page=30&page=1'
    ])
  })

  it('pages a busy release list until it finds the matching product line', async () => {
    const digest = 'a'.repeat(64)
    const assetName = 'com.bitwarden.authenticator-2026.12.0.ipa.zip'
    const busy = Array.from({ length: 30 }, (_, index) =>
      release(
        `nightly-${index}`,
        [asset(`nightly-${index}`, 'other.ipa')],
        '2026-12-10T00:00:00Z'
      )
    )
    const requested: string[] = []
    const deps = resolveCatalogDeps({
      store: store(),
      http: {
        request: async (request: HttpRequest) => {
          requested.push(request.url)
          return request.url.endsWith('page=1')
            ? respond(200, releaseList(busy))
            : respond(
                200,
                releaseList([authenticatorRelease(assetName, digest)])
              )
        }
      }
    })

    await expect(findGithubAsset(deps, query)).resolves.toMatchObject({
      kind: 'found',
      asset: { version: 'v2026.12.0-bwa', sha256: digest }
    })
    expect(requested).toEqual([
      'https://api.github.com/repos/bitwarden/ios/releases?per_page=30&page=1',
      'https://api.github.com/repos/bitwarden/ios/releases?per_page=30&page=2'
    ])
  })

  it('bounds the release-list search instead of paging a busy repository forever', async () => {
    const busy = Array.from({ length: 30 }, (_, index) =>
      release(
        `nightly-${index}`,
        [asset(`nightly-${index}`, 'other.ipa')],
        '2026-12-10T00:00:00Z'
      )
    )
    const requested: string[] = []
    const deps = resolveCatalogDeps({
      store: store(),
      http: {
        request: async (request: HttpRequest) => {
          requested.push(request.url)
          return respond(200, releaseList(busy))
        }
      }
    })

    await expect(findGithubAsset(deps, query)).resolves.toEqual({
      kind: 'gone'
    })
    expect(requested).toHaveLength(4)
    expect(requested[3]).toBe(
      'https://api.github.com/repos/bitwarden/ios/releases?per_page=30&page=4'
    )
  })

  it('does not fall back to an older matching release when its newest tag lacks the asset', async () => {
    const digest = 'a'.repeat(64)
    const older = release(
      'v2026.11.0-bwa',
      [
        asset(
          'v2026.11.0-bwa',
          'com.bitwarden.authenticator-2026.11.0.ipa.zip',
          digest
        )
      ],
      '2026-11-08T00:00:00Z'
    )
    const { deps } = catalogDeps(
      releaseList([
        authenticatorRelease('unrelated.zip'),
        older,
        passwordManagerRelease
      ])
    )

    await expect(findGithubAsset(deps, query)).resolves.toEqual({
      kind: 'no-asset',
      version: 'v2026.12.0-bwa'
    })
  })

  it('uses the exact installed tag during refresh even when the channel has a pattern', async () => {
    const assetName = 'com.bitwarden.authenticator-2026.12.0.ipa.zip'
    const { deps, requested } = catalogDeps(
      JSON.stringify(authenticatorRelease(assetName, 'a'.repeat(64)))
    )

    await expect(
      findGithubAsset(deps, { ...query, tag: 'v2026.12.0-bwa' })
    ).resolves.toMatchObject({ kind: 'found' })
    expect(requested).toEqual([
      'https://api.github.com/repos/bitwarden/ios/releases/tags/v2026.12.0-bwa'
    ])
  })

  it('uses the public releases page as a strict fallback for a tag pattern', async () => {
    const digest = 'a'.repeat(64)
    const assetName = 'com.bitwarden.authenticator-2026.12.0.ipa.zip'
    const assetUrl = `https://github.com/bitwarden/ios/releases/download/v2026.12.0-bwa/${assetName}`
    const releasesHtml = [
      '<include-fragment src="https://github.com/bitwarden/ios/releases/expanded_assets/v2026.12.0-bwpm">',
      '<include-fragment src="https://github.com/bitwarden/ios/releases/expanded_assets/v2026.12.0-bwa">'
    ].join('')
    const assetsHtml = `<li><a href="/bitwarden/ios/releases/download/v2026.12.0-bwa/${assetName}"><span class="text-bold">${assetName}</span></a><span>sha256:${digest}</span></li>`
    const requested: string[] = []
    const deps = resolveCatalogDeps({
      store: store(),
      http: {
        request: async (request: HttpRequest) => {
          requested.push(`${request.method} ${request.url}`)
          if (request.url.startsWith('https://api.github.com/'))
            return respond(403, '{}', { 'x-ratelimit-remaining': '0' })
          if (request.url.includes('/releases/expanded_assets/'))
            return respond(200, assetsHtml)
          if (request.url.endsWith('/releases'))
            return respond(200, releasesHtml)
          if (request.method === 'HEAD' && request.url === assetUrl)
            return respond(200, '', { 'content-length': '100' })

          return respond(404, 'not found')
        }
      }
    })

    await expect(findGithubAsset(deps, query)).resolves.toEqual({
      kind: 'found',
      asset: {
        version: 'v2026.12.0-bwa',
        url: assetUrl,
        name: assetName,
        size: 100,
        sha256: digest,
        checksumSource: 'github-html'
      }
    })
    expect(requested).toEqual([
      'GET https://api.github.com/repos/bitwarden/ios/releases?per_page=30&page=1',
      'GET https://github.com/bitwarden/ios/releases',
      'GET https://github.com/bitwarden/ios/releases/expanded_assets/v2026.12.0-bwa',
      `HEAD ${assetUrl}`
    ])
  })

  it('accepts a tag pattern in the manifest, but not beside a pinned tag', () => {
    const location = {
      repo: 'bitwarden/ios',
      tagPattern: 'v*-bwa',
      asset: 'com.bitwarden.authenticator-*.ipa.zip'
    }

    expect(githubLocationSchema.safeParse({ github: location }).success).toBe(
      true
    )
    expect(
      githubLocationSchema.safeParse({
        github: { ...location, tag: 'v2026.12.0-bwa' }
      }).success
    ).toBe(false)
  })
})

describe('findGithubAsset error precedence', () => {
  const latestQuery = { repo: 'x/y', asset: 'X.ipa' }

  const depsForStatus = (status: number, headers = {}) =>
    resolveCatalogDeps({
      store: store(),
      http: {
        request: async (request: HttpRequest) =>
          request.url.startsWith('https://api.github.com/')
            ? respondWithBrokenBody(status, headers)
            : respond(404, 'not found')
      }
    })

  it('treats a missing release as gone without reading its error body', async () => {
    await expect(
      findGithubAsset(depsForStatus(404), latestQuery)
    ).resolves.toEqual({ kind: 'gone' })
  })

  it('keeps rate limiting distinct without reading its error body', async () => {
    await expect(
      findGithubAsset(depsForStatus(429), latestQuery)
    ).rejects.toMatchObject({ code: ErrorCode.GithubRateLimited })
  })
})
