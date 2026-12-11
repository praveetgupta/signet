import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createDirectDownloader } from '@desktop/main/adapters/direct-download.ts'
import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { ErrorCode, type HttpClient } from '@signet/kernel'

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
      url: 'https://example.com/apps/Other.ipa?token=secret#fragment',
      sha256
    })

    expect(first).toMatchObject({ cached: false, sha256 })
    expect(second).toMatchObject({ cached: true, sha256 })
    expect(progress.at(-1)).toEqual({ received: 10, total: 10 })
    expect(requests).toBe(1)
    expect(first.file.name).toBe('Thing.ipa')
  })

  it('reuses pinned inspection bytes when a signed link changes only its query', async () => {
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
    const url = 'https://example.com/apps/Thing.ipa'

    const first = await downloader.download({ url: `${url}?token=one` })
    const second = await downloader.download({
      url: `${url}?token=two#fragment`,
      sha256: first.sha256
    })

    expect(second).toMatchObject({ cached: true, sha256: first.sha256 })
    expect(requests).toBe(1)
  })

  it('continues an interrupted inspection download when the install pin arrives', async () => {
    const url = 'https://example.com/download.ipa?file=app'
    const bytes = 'downloaded'
    let calls = 0
    let resumable = false
    const ranges: (string | undefined)[] = []
    const http: HttpClient = {
      request: async (request) => {
        calls += 1
        ranges.push(request.headers?.Range)
        if (calls === 1)
          return {
            status: 200,
            headers: { 'content-length': String(bytes.length) },
            body: bodyOf(bytes.slice(0, 5))
          }
        if (!resumable) return { status: 500, headers: {}, body: bodyOf('') }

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

    await expect(downloader.download({ url })).rejects.toThrow()
    resumable = true
    const result = await downloader.download({
      url,
      sha256: 'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    })

    expect(result.sha256).toBe(
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    )
    expect(ranges.at(-1)).toBe('bytes=5-')
  })

  it('does not resume one resource query into another', async () => {
    const firstUrl = 'https://example.com/download.ipa?file=first'
    const secondUrl = 'https://example.com/download.ipa?file=second'
    let firstCalls = 0
    let secondRange: string | undefined
    const http: HttpClient = {
      request: async (request) => {
        if (request.url === firstUrl) {
          firstCalls += 1
          if (firstCalls === 1)
            return {
              status: 200,
              headers: { 'content-length': '10' },
              body: bodyOf('aaaaa')
            }

          return { status: 500, headers: {}, body: bodyOf('') }
        }
        if (request.url === secondUrl) {
          secondRange = request.headers?.Range

          return {
            status: 200,
            headers: { 'content-length': '10' },
            body: bodyOf('bbbbbbbbbb')
          }
        }

        throw new Error(`unexpected URL ${request.url}`)
      }
    }
    const downloader = createDirectDownloader({
      http,
      store: createFileDownloadStore(await tempDir()),
      sleep: async () => {}
    })

    await expect(downloader.download({ url: firstUrl })).rejects.toThrow()
    const result = await downloader.download({ url: secondUrl })
    const text = await new Response(result.file.stream()).text()

    expect(secondRange).toBeUndefined()
    expect(text).toBe('bbbbbbbbbb')
  })

  it('refuses local-network links before touching the network or cache', async () => {
    let requests = 0
    const http: HttpClient = {
      request: async () => {
        requests += 1
        return { status: 200, headers: {}, body: bodyOf('ipa') }
      }
    }
    const downloader = createDirectDownloader({
      http,
      store: createFileDownloadStore(await tempDir())
    })

    await expect(
      downloader.download({ url: 'https://192.168.1.10/App.ipa' })
    ).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed,
      data: { reason: 'unsafe-url' }
    })
    expect(requests).toBe(0)
  })
})
