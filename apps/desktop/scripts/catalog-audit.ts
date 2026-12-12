// Maintainer tool: downloads every stable catalog release and inspects the IPA itself. Resolution proves the asset
// and checksum; this proves the catalog's bundle ids and minimum-iOS metadata against the bytes users would install.
//
//   pnpm --filter @signet/desktop catalog-audit
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import { createCatalog } from '@signet/catalog'
import type { HttpClient } from '@signet/kernel'
import { inspectIpa } from '@signet/signer'

const versionNumber = (version: string): number =>
  version
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
    .reduce((packed, part) => packed * 1000 + part, 0)

const cacheDir = await mkdtemp(join(tmpdir(), 'signet-catalog-audit-'))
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
  // Always the checkout's built-in manifest: auditing a catalog change must not read the older copy published on main.
  config: { manifestUrl: 'http://127.0.0.1:9/catalog-unavailable' }
})
const manifest = await catalog.manifest()
let failures = 0

console.log(`auditing ${manifest.apps.length} catalog apps; cache ${cacheDir}`)
for (const app of manifest.apps) {
  if (!app.channels.stable) continue
  try {
    const release = await catalog.resolve(app.id, 'stable')
    const downloaded = await catalog.download(release)
    const inspection = await inspectIpa(downloaded.file)
    const problems: string[] = []
    if (inspection.app.identifier !== app.bundleId)
      problems.push(
        `bundle id catalog=${app.bundleId} actual=${inspection.app.identifier}`
      )
    const catalogMinimum = app.minimumIos
    const actualMinimum = inspection.app.minimumOSVersion
    if (
      catalogMinimum &&
      actualMinimum &&
      versionNumber(catalogMinimum) < versionNumber(actualMinimum)
    )
      problems.push(
        `minimum iOS catalog=${catalogMinimum} actual=${actualMinimum}`
      )
    if (!actualMinimum) problems.push('actual MinimumOSVersion missing')
    if (!inspection.app.architectures.includes('arm64'))
      problems.push(
        `architectures ${inspection.app.architectures.join(',') || 'none'}`
      )
    if (problems.length > 0) failures++
    const summary = `${app.id}: ${inspection.app.name} ${inspection.app.version ?? release.version}; id ${inspection.app.identifier}; min ${actualMinimum ?? '?'}; arch ${inspection.app.architectures.join(',') || 'none'}; nested ${inspection.nested.length}`
    console.log(
      problems.length ? `${summary}; PROBLEMS ${problems.join(' | ')}` : summary
    )
  } catch (error) {
    failures++
    console.log(
      `${app.id}: ERROR ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

console.log(failures ? `audit failed for ${failures} apps` : 'audit passed')
if (failures) process.exitCode = 1
