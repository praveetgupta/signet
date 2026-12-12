// Maintainer tool: checks this checkout's catalog releases and curated icons against GitHub (no account needed; set GITHUB_TOKEN when the
// unauthenticated API rate limit is exhausted).
//
//   pnpm --filter @signet/desktop catalog-probe              # resolve every app and channel
//   pnpm --filter @signet/desktop catalog-probe download sidestore stable   # also download (to a temp cache)
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import {
  type Catalog,
  type Channel,
  createCatalog,
  type DownloadProgress,
  withSupplementaryArtwork
} from '@signet/catalog'
import { type HttpClient, SignetError } from '@signet/kernel'

const CHANNELS = ['stable', 'nightly'] as const

const describe = (error: unknown) =>
  error instanceof SignetError
    ? `${error.code} ${JSON.stringify(error.data ?? {})}`
    : String(error)

/** Resolves one channel of one app and prints the release, or why it could not be resolved. */
const printRelease = async (
  catalog: Catalog,
  appId: string,
  channel: Channel
) => {
  try {
    const release = await catalog.resolve(appId, channel)
    console.log(
      `${appId} ${channel}: ${release.version} ${release.fileName} ${release.size ?? '?'} bytes, sha256 ${release.sha256.slice(0, 12)}…, from ${release.from}`
    )
  } catch (error) {
    console.log(`${appId} ${channel}: ✗ ${describe(error)}`)
  }
}

const printIcon = async (catalog: Catalog, appId: string, url: string) => {
  const icon = await catalog.icon(url)
  console.log(
    icon
      ? `${appId} icon: validated raster data, ${icon.length} data-url characters`
      : `${appId} icon: ✗ unavailable or unsafe`
  )
}

const printEveryRelease = async (catalog: Catalog) => {
  const manifest = await catalog.manifest()
  for (const app of withSupplementaryArtwork(manifest.apps)) {
    for (const channel of CHANNELS) {
      if (app.channels[channel]) await printRelease(catalog, app.id, channel)
    }
    if (app.iconUrl) await printIcon(catalog, app.id, app.iconUrl)
  }
}

/** Prints progress in 25% steps. */
const progressPrinter = () => {
  let last = 0

  return ({ received, total }: DownloadProgress) => {
    const percent = total ? Math.floor((received / total) * 100) : 0
    if (percent < last + 25) return
    last = percent
    console.log(`  ${percent}%`)
  }
}

const download = async (
  catalog: Catalog,
  cacheDir: string,
  appId: string,
  channel: Channel
) => {
  const release = await catalog.resolve(appId, channel)
  const result = await catalog.download(release, {
    onProgress: progressPrinter()
  })
  console.log(
    `downloaded ${result.file.size} bytes, sha256 ${result.sha256.slice(0, 16)}…, cache ${cacheDir}`
  )
}

const [command = 'resolve', appId, channel] = process.argv.slice(2)
const cacheDir = await mkdtemp(join(tmpdir(), 'signet-catalog-'))
const nodeHttp = createNodeHttpClient({ publicOnly: true })
const githubToken = process.env.GITHUB_TOKEN ?? process.env.GITHUB_USER_TOKEN
const http: HttpClient = {
  request: (request) =>
    nodeHttp.request({
      ...request,
      headers: {
        ...request.headers,
        ...(githubToken && request.url.startsWith('https://api.github.com/')
          ? { authorization: `Bearer ${githubToken}` }
          : {})
      }
    })
}
const catalog = createCatalog({
  http,
  store: createFileDownloadStore(cacheDir),
  // Always the checkout's built-in manifest: probing a catalog change must not read the older copy published on main.
  config: { manifestUrl: 'http://127.0.0.1:9/catalog-unavailable' }
})

await printEveryRelease(catalog)
if (command === 'download' && appId && channel)
  await download(catalog, cacheDir, appId, channel as Channel)
