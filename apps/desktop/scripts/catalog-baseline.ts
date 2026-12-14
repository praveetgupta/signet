// Maintainer tool: accepts the current upstream artifact as the reviewed capability baseline for mutable channels.
// Use this only after inspecting the upstream release and any catalog-audit drift; never as a way to silence a review.
//
//   pnpm --filter @signet/desktop catalog-baseline -- --all
//   pnpm --filter @signet/desktop catalog-baseline -- ppsspp
//   pnpm --filter @signet/desktop catalog-baseline -- ppsspp stable
import { mkdtemp, rename, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import type { CatalogApp, Channel } from '@signet/catalog'
import { createCatalog } from '@signet/catalog'
import type { HttpClient } from '@signet/kernel'
import { inspectIpa } from '@signet/signer'

import {
  baselineCatalogProblems,
  capabilityBaselineFacts,
  capabilityBaselinePath,
  containsUnreadableFacts,
  mutableBaselineChannels,
  readCapabilityBaselines,
  serializeCapabilityBaselines
} from './catalog-capability-baseline.ts'
import type { CapabilityBaselineFile } from './types.ts'

type Target = {
  readonly app: CatalogApp
  readonly channel: Channel
}

const usage = `usage:
  catalog-baseline -- --all                 accept every mutable channel after review
  catalog-baseline -- <app-id>              accept every mutable channel of one app
  catalog-baseline -- <app-id> <channel>    accept one mutable stable/nightly channel`

const emptyBaselines = (): CapabilityBaselineFile => ({ version: 1, apps: {} })

const missingFile = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 'ENOENT'

const readExisting = async (path: string): Promise<CapabilityBaselineFile> => {
  try {
    return await readCapabilityBaselines(path)
  } catch (error) {
    if (missingFile(error)) return emptyBaselines()
    throw error
  }
}

const targetsForApp = (
  app: CatalogApp,
  channel?: Channel
): readonly Target[] => {
  const mutable = mutableBaselineChannels(app)
  const channels = channel ? [channel] : mutable
  for (const candidate of channels)
    if (!mutable.includes(candidate))
      throw new Error(
        `${app.id} ${candidate} is not a mutable checksumless channel`
      )

  return channels.map((candidate) => ({ app, channel: candidate }))
}

const targets = async (
  catalog: ReturnType<typeof createCatalog>,
  args: readonly string[]
): Promise<readonly Target[]> => {
  const manifest = await catalog.manifest()
  if (args[0] === '--all' && args.length === 1)
    return manifest.apps.flatMap((app) => [...targetsForApp(app)])

  const [appId, channel] = args
  const app = manifest.apps.find((candidate) => candidate.id === appId)
  if (!app) throw new Error(`unknown catalog app ${appId ?? ''}`.trim())
  if (channel !== undefined && channel !== 'stable' && channel !== 'nightly')
    throw new Error(`unknown channel ${channel}`)

  return targetsForApp(app, channel)
}

const catalogClient = (cacheDir: string) => {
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

  return createCatalog({
    http,
    store: createFileDownloadStore(cacheDir),
    config: { manifestUrl: 'http://127.0.0.1:9/catalog-unavailable' }
  })
}

const rawArgs = process.argv.slice(2)
const args = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs
if (args.length === 0 || args.includes('--help')) {
  console.log(usage)
  process.exitCode = args.length === 0 ? 1 : 0
} else {
  const cacheDir =
    process.env.SIGNET_CATALOG_AUDIT_CACHE ??
    (await mkdtemp(join(tmpdir(), 'signet-catalog-baseline-')))
  const catalog = catalogClient(cacheDir)
  const selected = await targets(catalog, args)
  if (selected.length === 0) throw new Error('no mutable channels selected')

  const path = capabilityBaselinePath()
  const current = await readExisting(path)
  const apps: CapabilityBaselineFile['apps'] = { ...current.apps }
  const reviewedAt = new Date().toISOString().slice(0, 10)

  for (const { app, channel } of selected) {
    const release = await catalog.resolve(app.id, channel)
    const downloaded = await catalog.download(release)
    const inspection = await inspectIpa(downloaded.file)
    const facts = capabilityBaselineFacts(inspection)
    if (containsUnreadableFacts(facts))
      throw new Error(
        `${app.id} ${channel} has unreadable capability facts; improve entitlement inspection before accepting it`
      )
    const entry = {
      reviewedAt,
      reviewedVersion: release.version,
      reviewedSha256: release.sha256,
      facts
    }
    const artifactProblems = baselineCatalogProblems(app, entry)
    if (artifactProblems.length > 0)
      throw new Error(
        `${app.id} ${channel} does not satisfy the catalog artifact requirements: ${artifactProblems.join(' | ')}`
      )
    apps[app.id] = {
      ...apps[app.id],
      [channel]: entry
    }
    console.log(
      `accepted ${app.id} ${channel} ${release.version} as the reviewed capability baseline`
    )
  }

  const output = serializeCapabilityBaselines({ version: 1, apps })
  const temporary = join(
    dirname(path),
    `.capability-baselines-${process.pid}.tmp`
  )
  await writeFile(temporary, output)
  await rename(temporary, path)
  console.log(`wrote ${path}`)
}
