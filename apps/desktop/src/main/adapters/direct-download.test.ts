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
  it('reports the exact checksum of a download that did not supply one', async () => {
    const http: HttpClient = {
      request: async () => ({
        status: 200,
        headers: { 'content-length': '10' },
        body: bodyOf('downloaded')
      })
    }
    const downloader = createDirectDownloader({
      http,
      store: createFileDownloadStore(await tempDir())
    })

    const result = await downloader.download({
      url: 'https://example.com/apps/Unverified.ipa'
    })

    expect(result.sha256).toBe(
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    )
  })

  it('hashes the old and new bytes together across a resumed download', async () => {
    const bytes = 'downloaded'
    let requests = 0
    const http: HttpClient = {
      request: async (request) => {
        requests += 1
        if (!request.headers?.Range)
          return {
            status: 200,
            headers: { 'content-length': String(bytes.length) },
            body: bodyOf(bytes.slice(0, 5))
          }

        return {
          status: 206,
          headers: {
            'content-range': `bytes 5-${bytes.length - 1}/${bytes.length}`
          },
          body: bodyOf(bytes.slice(5))
        }
      }
    }
    const downloader = createDirectDownloader({
      http,
      store: createFileDownloadStore(await tempDir()),
      sleep: async () => {}
    })

    const result = await downloader.download({
      url: 'https://example.com/apps/Resumed.ipa'
    })

    expect(result.sha256).toBe(
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    )
    expect(requests).toBe(2)
  })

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

    expect(first).toMatchObject({ cached: false, sha256 })
    expect(second).toMatchObject({ cached: true, sha256 })
    expect(progress.at(-1)).toEqual({ received: 10, total: 10 })
    expect(requests).toBe(1)
    expect(first.file.name).toBe('Thing.ipa')
  })
})
