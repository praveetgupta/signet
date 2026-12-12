import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { portPair } from '@desktop/main/rpc/__tests__/port-pair.ts'
import { createIpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'
import { messagePortTransport } from '@desktop/main/rpc/message-port-transport.ts'
import { createIpaResolver } from '@desktop/main/rpc/resolve-ipa.ts'
import type { Engine } from '@signet/installer'
import { ErrorCode, type HttpClient, SignetError } from '@signet/kernel'
import { createEngineClient, createRpcServer } from '@signet/rpc'

const dirs: string[] = []
const tempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'signet-rpc-'))
  dirs.push(dir)
  return dir
}
afterEach(async () => {
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})

const bodyOf = (text: string) =>
  new Blob([text]).stream() as ReadableStream<Uint8Array>

describe('messagePortTransport', () => {
  it('carries the protocol between main and renderer ports, and reports the close', async () => {
    const [mainPort, rendererPort] = portPair()
    const engine = {
      listDevices: async () => [{ udid: 'UDID1' }]
    } as unknown as Engine
    createRpcServer({
      engine,
      transport: messagePortTransport(mainPort),
      resolveIpa: vi.fn()
    })
    const client = createEngineClient(messagePortTransport(rendererPort))

    expect(await client.listDevices()).toEqual([{ udid: 'UDID1' }])

    const pending = client.listAccounts()
    mainPort.close()
    await expect(pending).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
  })
})

describe('createIpaResolver', () => {
  it('opens a registered picked file, and refuses one that cannot be read', async () => {
    const dir = await tempDir()
    const path = join(dir, 'My App.ipa')
    const missing = join(dir, 'missing.ipa')
    await writeFile(path, 'ipa bytes')
    const files = createIpaFileRegistry()
    const fileId = files.register(path) as string
    const missingId = files.register(missing) as string
    const resolve = createIpaResolver({
      files,
      http: { request: vi.fn() },
      store: createFileDownloadStore(dir)
    })
    const signal = new AbortController().signal

    const file = await resolve({ kind: 'file', fileId }, signal)
    expect({ name: file.name, size: file.size }).toEqual({
      name: 'My App.ipa',
      size: 9
    })
    await expect(
      resolve({ kind: 'file', fileId: missingId }, signal)
    ).rejects.toMatchObject({
      code: ErrorCode.InvalidBundle
    })
  })

  it('opens only registered app archives: a renderer cannot name any other file', async () => {
    const dir = await tempDir()
    const upper = join(dir, 'Upper.IPA')
    const zipped = join(dir, 'Zipped.zip')
    const unopened = join(dir, 'Unopened.ipa')
    await writeFile(upper, 'ipa bytes')
    await writeFile(zipped, 'zip bytes')
    await writeFile(unopened, 'not for this renderer')
    const files = createIpaFileRegistry()
    const upperId = files.register(upper) as string
    const resolve = createIpaResolver({
      files,
      http: { request: vi.fn() },
      store: createFileDownloadStore(dir)
    })
    const signal = new AbortController().signal

    for (const fileId of [
      unopened,
      'relative/app.ipa',
      'ffffffff-ffff-ffff-ffff-ffffffffffff'
    ])
      await expect(
        resolve({ kind: 'file', fileId }, signal)
      ).rejects.toMatchObject({ code: ErrorCode.InvalidBundle })
    const file = await resolve({ kind: 'file', fileId: upperId }, signal)
    expect(file.name).toBe('Upper.IPA')
    const zippedId = files.register(zipped) as string
    const zippedFile = await resolve({ kind: 'file', fileId: zippedId }, signal)
    expect(zippedFile.name).toBe('Zipped.zip')
  })

  it('downloads a URL into the download store', async () => {
    const http: HttpClient = {
      request: async ({ url }) =>
        url.endsWith('gone.ipa')
          ? { status: 404, headers: {}, body: bodyOf('') }
          : { status: 200, headers: {}, body: bodyOf('downloaded') }
    }
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry()
    })
    const signal = new AbortController().signal

    const file = await resolve(
      { kind: 'url', url: 'https://example.com/apps/Thing.ipa' },
      signal
    )
    expect(file.name).toBe('Thing.ipa')
    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(
      'downloaded'
    )
    await expect(
      resolve({ kind: 'url', url: 'https://example.com/gone.ipa' }, signal)
    ).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed,
      data: { status: 404 }
    })
  })

  it('starts a temporary direct-download failure again, but never a missing file', async () => {
    let temporaryAnswers = 0
    const temporaryHttp: HttpClient = {
      request: async () => {
        temporaryAnswers += 1
        if (temporaryAnswers === 1)
          return { status: 503, headers: {}, body: bodyOf('') }
        if (temporaryAnswers === 2)
          throw new SignetError(ErrorCode.Offline, {
            data: { host: 'example.com' }
          })
        return { status: 200, headers: {}, body: bodyOf('downloaded') }
      }
    }
    const temporary = createIpaResolver({
      http: temporaryHttp,
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry(),
      sleep: async () => {}
    })
    const signal = new AbortController().signal

    const file = await temporary(
      { kind: 'url', url: 'https://example.com/apps/Thing.ipa' },
      signal
    )

    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(
      'downloaded'
    )
    expect(temporaryAnswers).toBe(3)

    let missingAnswers = 0
    const missing = createIpaResolver({
      http: {
        request: async () => {
          missingAnswers += 1
          return { status: 404, headers: {}, body: bodyOf('') }
        }
      },
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry(),
      sleep: async () => {}
    })
    await expect(
      missing({ kind: 'url', url: 'https://example.com/gone.ipa' }, signal)
    ).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed,
      data: { status: 404 }
    })
    expect(missingAnswers).toBe(1)
  })

  it('resumes an interrupted direct download with a validated range request', async () => {
    const bytes = 'downloaded'
    const ranges: Array<string | undefined> = []
    let requests = 0
    const http: HttpClient = {
      request: async (request) => {
        requests += 1
        const range = request.headers?.Range
        ranges.push(range)
        if (!range)
          return {
            status: 200,
            headers: { 'content-length': String(bytes.length) },
            body: bodyOf(bytes.slice(0, 5))
          }

        return {
          status: 206,
          headers: {
            'content-range': `bytes 5-${bytes.length - 1}/${bytes.length}`,
            'content-length': String(bytes.length - 5)
          },
          body: bodyOf(bytes.slice(5))
        }
      }
    }
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry(),
      sleep: async () => {}
    })

    const file = await resolve(
      { kind: 'url', url: 'https://example.com/apps/Thing.ipa' },
      new AbortController().signal
    )

    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(bytes)
    expect(requests).toBe(2)
    expect(ranges).toEqual([undefined, 'bytes=5-'])
  })

  it('keeps a cancelled direct download resumable for the next attempt', async () => {
    const bytes = 'downloaded'
    const url = 'https://example.com/apps/Thing.ipa'
    const key = `urls/${createHash('sha256').update(url).digest('hex')}/Thing.ipa`
    const store = createFileDownloadStore(await tempDir())
    let requests = 0
    const http: HttpClient = {
      request: async (request) => {
        requests += 1
        if (requests === 1) {
          const body = new ReadableStream<Uint8Array>({
            start: (controller) => {
              controller.enqueue(new TextEncoder().encode(bytes.slice(0, 5)))
              request.signal?.addEventListener(
                'abort',
                () => controller.error(request.signal?.reason),
                { once: true }
              )
            }
          })

          return {
            status: 200,
            headers: { 'content-length': String(bytes.length) },
            body
          }
        }
        expect(request.headers?.Range).toBe('bytes=5-')

        return {
          status: 206,
          headers: {
            'content-range': `bytes 5-${bytes.length - 1}/${bytes.length}`
          },
          body: bodyOf(bytes.slice(5))
        }
      }
    }
    const resolve = createIpaResolver({
      http,
      store,
      sleep: async () => {},
      files: createIpaFileRegistry()
    })
    const first = new AbortController()
    const cancelled = resolve({ kind: 'url', url }, first.signal)
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if ((await store.partial(key))?.size === 5) break
      await new Promise((resolveWait) => setTimeout(resolveWait, 5))
    }
    expect((await store.partial(key))?.size).toBe(5)
    first.abort()

    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect((await store.partial(key))?.size).toBe(5)
    const file = await resolve(
      { kind: 'url', url },
      new AbortController().signal
    )
    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(bytes)
    expect(requests).toBe(2)
  })

  it('promotes a complete direct partial left by an interrupted process without downloading again', async () => {
    const url = 'https://example.com/apps/Thing.ipa'
    const key = `urls/${createHash('sha256').update(url).digest('hex')}/Thing.ipa`
    const store = createFileDownloadStore(await tempDir())
    await store.putPartial(
      `${key}.resume.json`,
      bodyOf(JSON.stringify({ version: 1, size: 10 })),
      0
    )
    await store.putPartial(key, bodyOf('downloaded'), 0)
    let requests = 0
    const resolve = createIpaResolver({
      http: {
        request: async () => {
          requests += 1
          return { status: 200, headers: {}, body: bodyOf('') }
        }
      },
      store,
      files: createIpaFileRegistry()
    })

    const file = await resolve(
      { kind: 'url', url },
      new AbortController().signal
    )

    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(
      'downloaded'
    )
    expect(requests).toBe(0)
  })

  it('restarts a direct download when the server answers a bad range', async () => {
    const bytes = 'downloaded'
    let requests = 0
    const http: HttpClient = {
      request: async (request) => {
        requests += 1
        if (request.headers?.Range && requests === 2)
          return {
            status: 206,
            headers: {
              'content-range': `bytes 4-${bytes.length - 1}/${bytes.length}`
            },
            body: bodyOf(bytes.slice(5))
          }

        return {
          status: 200,
          headers: { 'content-length': String(bytes.length) },
          body: bodyOf(requests === 1 ? bytes.slice(0, 5) : bytes)
        }
      }
    }
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry(),
      sleep: async () => {}
    })

    const file = await resolve(
      { kind: 'url', url: 'https://example.com/apps/Thing.ipa' },
      new AbortController().signal
    )

    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(bytes)
    expect(requests).toBe(3)
  })

  it('reuses a completed direct download only when its checksum matches', async () => {
    const sha256 =
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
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
    const dir = await tempDir()
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(dir),
      files: createIpaFileRegistry()
    })
    const signal = new AbortController().signal
    const url = 'https://example.com/apps/Thing.ipa'
    const ipa = {
      kind: 'url' as const,
      url,
      sha256
    }

    const first = await resolve(ipa, signal)
    const second = await resolve(ipa, signal)

    expect(second.name).toBe(first.name)
    expect(second.size).toBe(first.size)
    expect(new TextDecoder().decode(await second.slice(0, second.size))).toBe(
      'downloaded'
    )
    expect(requests).toBe(1)

    const key = `sha256/${sha256}/Thing.ipa`
    await writeFile(join(dir, key), 'corrupted!')
    await resolve(ipa, signal)
    expect(requests).toBe(2)

    const unverified = {
      kind: 'url' as const,
      url: 'https://example.com/apps/Other.ipa'
    }
    await resolve(unverified, signal)
    await resolve(unverified, signal)
    expect(requests).toBe(4)
  })

  it('verifies an optional SHA-256 before keeping a direct download', async () => {
    const sha256 =
      'b7a8a844a613be796bc1892dc480f9d92c50d32a5713a87758e5c5addc4ec814'
    const wrong = '0'.repeat(64)
    const http: HttpClient = {
      request: async () => ({
        status: 200,
        headers: {},
        body: bodyOf('downloaded')
      })
    }
    const dir = await tempDir()
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(dir),
      files: createIpaFileRegistry()
    })
    const signal = new AbortController().signal

    const file = await resolve(
      { kind: 'url', url: 'https://example.com/apps/Thing.ipa', sha256 },
      signal
    )
    expect(new TextDecoder().decode(await file.slice(0, file.size))).toBe(
      'downloaded'
    )
    await expect(
      resolve(
        {
          kind: 'url',
          url: 'https://example.com/apps/Thing.ipa',
          sha256: wrong
        },
        signal
      )
    ).rejects.toMatchObject({ code: ErrorCode.ChecksumMismatch })
    const entries = await readdir(dir, { recursive: true })
    expect(entries.some((entry) => String(entry).includes('.partial-'))).toBe(
      false
    )
  })

  it('refuses a direct URL whose declared size is over the limit', async () => {
    const http: HttpClient = {
      request: async () => ({
        status: 200,
        headers: { 'content-length': '6' },
        body: bodyOf('123456')
      })
    }
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(await tempDir()),
      files: createIpaFileRegistry(),
      maxBytes: 5
    })

    await expect(
      resolve(
        { kind: 'url', url: 'https://example.com/Big.ipa' },
        new AbortController().signal
      )
    ).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed,
      data: { maxBytes: 5 }
    })
  })

  it('stops an endless direct download at the limit and removes the partial file', async () => {
    const dir = await tempDir()
    const http: HttpClient = {
      request: async () => ({
        status: 200,
        headers: { 'content-length': '5' },
        body: bodyOf('123456')
      })
    }
    const resolve = createIpaResolver({
      http,
      store: createFileDownloadStore(dir),
      maxBytes: 5,
      files: createIpaFileRegistry()
    })

    await expect(
      resolve(
        { kind: 'url', url: 'https://example.com/Big.ipa' },
        new AbortController().signal
      )
    ).rejects.toMatchObject({
      code: ErrorCode.DownloadFailed,
      data: { maxBytes: 5 }
    })
    const entries = await readdir(dir, { recursive: true })
    expect(entries.some((entry) => String(entry).includes('.partial'))).toBe(
      false
    )
  })
})
