// Fetches and verifies the live signed Apple client configuration exactly as the desktop startup path does.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import { loadAppleClientConfig } from '@desktop/main/apple-config/load.ts'
import { silentLogger } from '@signet/kernel'

const dir = await mkdtemp(join(tmpdir(), 'signet-apple-config-probe-'))
try {
  const result = await loadAppleClientConfig({
    http: createNodeHttpClient({ publicOnly: true }),
    cachePath: join(dir, 'apple-client-config.json'),
    tufCachePath: join(dir, 'sigstore'),
    logger: silentLogger,
    startupBudgetMs: 20_000
  })
  console.log(
    JSON.stringify(
      {
        source: result.source,
        version: result.version,
        overrides: result.overrides
      },
      null,
      2
    )
  )
  if (result.source !== 'remote')
    throw new Error(
      `expected a fresh remote configuration, got ${result.source}`
    )
} finally {
  await rm(dir, { recursive: true, force: true })
}
