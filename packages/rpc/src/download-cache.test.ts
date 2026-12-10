import { describe, expect, it } from 'vitest'

import { createFakeEngine } from '@rpc/__tests__/fake-engine.ts'
import { createEngineClient } from '@rpc/application/client.ts'
import { createRpcServer } from '@rpc/application/server.ts'
import type { DownloadCache } from '@rpc/domain/ports/download-cache.ts'
import { createMemoryTransportPair } from '@rpc/infrastructure/memory-transport.ts'
import { bytesFileSource } from '@signet/kernel'

const setup = (downloadCache?: DownloadCache) => {
  const [serverEnd, clientEnd] = createMemoryTransportPair()
  createRpcServer({
    engine: createFakeEngine().engine,
    transport: serverEnd,
    resolveIpa: async () => bytesFileSource('app.ipa', new Uint8Array()),
    ...(downloadCache ? { downloadCache } : {})
  })

  return createEngineClient(clientEnd)
}

describe('engine download cache', () => {
  it('answers the host cache size and clears it', async () => {
    let cache = { bytes: 42, files: 2 }
    const client = setup({
      stats: async () => cache,
      clear: async () => {
        const removed = cache
        cache = { bytes: 0, files: 0 }
        return removed
      }
    })

    await expect(client.downloadCache()).resolves.toEqual({
      bytes: 42,
      files: 2
    })
    await expect(client.clearDownloadCache()).resolves.toEqual({
      bytes: 42,
      files: 2
    })
    await expect(client.downloadCache()).resolves.toEqual({
      bytes: 0,
      files: 0
    })
  })

  it('answers null when the host cannot manage its cache', async () => {
    const client = setup()

    await expect(client.downloadCache()).resolves.toBeNull()
    await expect(client.clearDownloadCache()).resolves.toBeNull()
  })
})
