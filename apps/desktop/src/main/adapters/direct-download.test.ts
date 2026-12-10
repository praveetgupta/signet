import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createDirectDownloader } from '@desktop/main/adapters/direct-download.ts'
import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import type { HttpClient } from '@signet/kernel'

const dirs: string[] = []
const tempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'signet-direct-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

const bodyOf = (text: string) =>
  new Blob([text]).stream() as ReadableStream<Uint8Array>

describe('createDirectDownloader', () => {
  it('reports byte progress and whether the answer came from the verified cache', async () => {
    let requests = 0
    const http: HttpClient = {
      request: async () => {
        requests += 1

        return {
          status: 200,
          headers: { 'content-length': '10' },
          body: bodyOf('downloaded')
        }
      }
    }
    const downloader = createDirectDownloader({
      http,
      store: createFileDownloadStore(await tempDir())
    })
    const progress: { received: number; total?: number | undefined }[] = []
    const sha256 =
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    const url = 'https://example.com/apps/Thing.ipa'

    const first = await downloader.download(
      { url, sha256 },
      { onProgress: (update) => progress.push(update) }
    )
    const second = await downloader.download({
      url: `${url}?token=secret#fragment`,
      sha256
    })

    expect(first.cached).toBe(false)
    expect(second.cached).toBe(true)
    expect(progress.at(-1)).toEqual({ received: 10, total: 10 })
    expect(requests).toBe(1)
    expect(first.file.name).toBe('Thing.ipa')
  })
})
