import { generateKeyPairSync } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile
} from 'node:fs/promises'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TLSSocket } from 'node:tls'

import { afterEach, describe, expect, it } from 'vitest'

import { nodeFileSource } from '@desktop/main/adapters/file-source.ts'
import { createNodeConnection } from '@desktop/main/adapters/node-connection.ts'
import { resolveUsbmuxdEndpoint } from '@desktop/main/adapters/usbmux/usbmuxd-endpoint.ts'
import {
  createPairRecord,
  decodePem,
  type PairRecord,
  tlsCredentials
} from '@signet/device'
import { ErrorCode, SignetError, utf8Decode, utf8Encode } from '@signet/kernel'

const readBodyLength = async (
  body: ReadableStream<Uint8Array>
): Promise<number> => {
  let bytes = 0
  for await (const chunk of body) bytes += chunk.byteLength

  return bytes
}

const servers: Server[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

/** A device stand-in: plaintext until "STARTTLS\n", then TLS with the device certificate, then echo. */
const startDevice = async (
  record: PairRecord,
  deviceKeyPem: string
): Promise<number> => {
  const server = createServer((socket: Socket) => {
    socket.once('data', (data) => {
      if (data.toString() !== 'STARTTLS\n') return socket.destroy()
      socket.write('OK\n', () => {
        const secure = new TLSSocket(socket, {
          isServer: true,
          cert: utf8Decode(record.deviceCertificate),
          key: deviceKeyPem,
          ca: [utf8Decode(record.rootCertificate)],
          requestCert: true,
          rejectUnauthorized: true,
          ciphers: 'DEFAULT:@SECLEVEL=0'
        })
        secure.on('data', (chunk) => secure.write(chunk))
        secure.on('error', () => secure.destroy())
      })
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no port')
  return address.port
}

const pairing = async () => {
  const device = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const record = await createPairRecord({
    devicePublicKey: utf8Encode(
      device.publicKey.export({ type: 'pkcs1', format: 'pem' }).toString()
    ),
    systemBuid: 'BUID',
    now: new Date(Date.now() - 60_000)
  })

  return {
    record,
    deviceKeyPem: device.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString()
  }
}

const plainConnect = (port: number) =>
  new Promise<Socket>((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port }, () => resolve(socket))
    socket.once('error', reject)
  })

const readLine = async (
  connection: ReturnType<typeof createNodeConnection>
): Promise<string> => {
  let text = ''
  while (!text.endsWith('\n')) {
    const chunk = await connection.read()
    if (!chunk) break
    text += utf8Decode(chunk)
  }
  return text
}

describe('Node connection', () => {
  it('upgrades to TLS in place, authenticating the device by its pinned certificate', async () => {
    const { record, deviceKeyPem } = await pairing()
    const connection = createNodeConnection(
      await plainConnect(await startDevice(record, deviceKeyPem))
    )
    await connection.write(utf8Encode('STARTTLS\n'))
    expect(await readLine(connection)).toBe('OK\n')
    await connection.startTls(tlsCredentials(record))
    await connection.write(utf8Encode('over tls\n'))
    expect(await readLine(connection)).toBe('over tls\n')
    await connection.close()
  })

  it('rejects a device whose certificate is not the pinned one', async () => {
    const { record, deviceKeyPem } = await pairing()
    const other = await pairing()
    const connection = createNodeConnection(
      await plainConnect(await startDevice(record, deviceKeyPem))
    )
    await connection.write(utf8Encode('STARTTLS\n'))
    await readLine(connection)
    const credentials = {
      ...tlsCredentials(record),
      expectedPeerCertificate: decodePem(other.record.deviceCertificate).der
    }
    const error = await connection
      .startTls(credentials)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SignetError)
    expect((error as SignetError).code).toBe(ErrorCode.InvalidPairRecord)
    await connection.close()
  })

  it('reports a failed handshake as a protocol error, not as an invalid pair record', async () => {
    const server = createServer((socket) => {
      socket.once('data', () => socket.write('OK\n', () => socket.destroy()))
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const { record } = await pairing()
    const connection = createNodeConnection(await plainConnect(address.port))
    await connection.write(utf8Encode('STARTTLS\n'))
    await readLine(connection)
    const error = await connection
      .startTls(tlsCredentials(record))
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SignetError)
    expect((error as SignetError).code).toBe(ErrorCode.DeviceProtocolError)
    expect((error as SignetError).message).toContain(
      'TLS handshake with the device failed'
    )
    await connection.close()
  })

  it('reports end of stream as null', async () => {
    const server = createServer((socket) => socket.end('bye'))
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const connection = createNodeConnection(await plainConnect(address.port))
    expect(utf8Decode((await connection.read()) ?? new Uint8Array())).toBe(
      'bye'
    )
    expect(await connection.read()).toBeNull()
  })
})

describe('usbmuxd endpoint', () => {
  it('uses the per-OS default and honours USBMUXD_SOCKET_ADDRESS', () => {
    expect(resolveUsbmuxdEndpoint('darwin', undefined)).toEqual({
      kind: 'unix',
      path: '/var/run/usbmuxd'
    })
    expect(resolveUsbmuxdEndpoint('linux', undefined)).toEqual({
      kind: 'unix',
      path: '/var/run/usbmuxd'
    })
    expect(resolveUsbmuxdEndpoint('win32', undefined)).toEqual({
      kind: 'tcp',
      host: '127.0.0.1',
      port: 27015
    })
    expect(resolveUsbmuxdEndpoint('linux', 'UNIX:/run/mux')).toEqual({
      kind: 'unix',
      path: '/run/mux'
    })
    expect(resolveUsbmuxdEndpoint('darwin', '10.0.0.2:27015')).toEqual({
      kind: 'tcp',
      // eslint-disable-next-line sonarjs/no-hardcoded-ip -- a private address, as USBMUXD_SOCKET_ADDRESS would hold it
      host: '10.0.0.2',
      port: 27015
    })
    expect(() => resolveUsbmuxdEndpoint('darwin', 'nonsense')).toThrow(
      SignetError
    )
  })
})

describe('file source', () => {
  it('streams and slices a file on disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'signet-'))
    try {
      const path = join(dir, 'App.ipa')
      await writeFile(path, '0123456789')
      const source = await nodeFileSource(path)
      expect(source).toMatchObject({ name: 'App.ipa', size: 10 })
      expect(utf8Decode(await source.slice(2, 5))).toBe('234')
      expect(utf8Decode(await source.slice(8, 50))).toBe('89')
      const chunks: Uint8Array[] = []
      for await (const chunk of source.stream()) chunks.push(chunk)
      expect(utf8Decode(Buffer.concat(chunks))).toBe('0123456789')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('HTTP redirects', () => {
  it('refuses HTTPS → HTTP and drops identifying headers on cross-host redirects', async () => {
    const { redirectTarget } = await import(
      '@desktop/main/adapters/http/redirects.ts'
    )
    const from = new URL('https://gsa.apple.com/auth')
    const headers = {
      'X-Apple-Identity-Token': 'secret',
      'X-Apple-I-MD': 'md',
      Accept: 'application/json'
    }
    expect(() =>
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- the downgrade under test must be refused
      redirectTarget(from, 'http://gsa.apple.com/auth', headers)
    ).toThrow(SignetError)
    expect(redirectTarget(from, '/other', headers).headers).toEqual(headers)
    expect(
      redirectTarget(from, 'https://elsewhere.example/x', headers).headers
    ).toEqual({
      Accept: 'application/json'
    })
    expect(() =>
      redirectTarget(from, 'https://192.168.1.10/admin', headers)
    ).toThrow(SignetError)
    expect(() =>
      redirectTarget(from, 'https://printer.lan/admin', headers)
    ).toThrow(SignetError)
  })
})

describe('file secret store', () => {
  it('persists values in a 0600 file and routes by prefix', async () => {
    const { createFileSecretStore } = await import(
      '@desktop/main/adapters/file-secret-store.ts'
    )
    const { createRoutedSecretStore } = await import(
      '@desktop/main/adapters/routed-secret-store.ts'
    )
    const { createMemorySecretStore } = await import(
      '@desktop/main/adapters/memory-secret-store.ts'
    )
    const { stat } = await import('node:fs/promises')
    const dir = await mkdtemp(join(tmpdir(), 'signet-secrets-'))
    try {
      const path = join(dir, 'nested', 'store.json')
      const store = createRoutedSecretStore(
        ['anisette/'],
        createFileSecretStore(path),
        createMemorySecretStore()
      )
      await store.set('anisette/state', utf8Encode('machine'))
      await store.set('apple/session', utf8Encode('in memory only'))
      const reopened = createFileSecretStore(path)
      expect(
        utf8Decode((await reopened.get('anisette/state')) ?? new Uint8Array())
      ).toBe('machine')
      expect(await reopened.get('apple/session')).toBeUndefined()
      if (process.platform !== 'win32')
        expect((await stat(path)).mode & 0o777).toBe(0o600)
      await reopened.delete('anisette/state')
      expect(
        await createFileSecretStore(path).get('anisette/state')
      ).toBeUndefined()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('HTTP client decompression', () => {
  it('reports a response body whose connection drops as offline', async () => {
    const { createNodeHttpClient } = await import(
      '@desktop/main/adapters/http-client.ts'
    )
    const { createServer: createHttpServer } = await import('node:http')
    const server = createHttpServer((_request, response) => {
      response.writeHead(200, { 'Content-Length': '100' })
      response.write('short')
      setTimeout(() => response.socket?.destroy(), 10)
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const response = await createNodeHttpClient().request({
      method: 'GET',
      url: `http://127.0.0.1:${address.port}/`
    })
    await expect(readBodyLength(response.body)).rejects.toMatchObject({
      code: ErrorCode.Offline
    })
  })

  it('keeps cancellation as cancellation when a response body stops', async () => {
    const { createNodeHttpClient } = await import(
      '@desktop/main/adapters/http-client.ts'
    )
    const { createServer: createHttpServer } = await import('node:http')
    const server = createHttpServer((_request, response) => {
      response.writeHead(200, { 'Content-Length': '100' })
      response.write('short')
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const controller = new AbortController()
    const response = await createNodeHttpClient().request({
      method: 'GET',
      url: `http://127.0.0.1:${address.port}/`,
      signal: controller.signal
    })
    setTimeout(() => controller.abort(), 20)

    await expect(readBodyLength(response.body)).rejects.toMatchObject({
      name: 'AbortError'
    })
  })

  it('decompresses gzip bodies the server sends', async () => {
    const { gzipSync } = await import('node:zlib')
    const { createNodeHttpClient } = await import(
      '@desktop/main/adapters/http-client.ts'
    )
    const { createServer: createHttpServer } = await import('node:http')
    const server = createHttpServer((_request, response) => {
      response.writeHead(200, {
        'Content-Encoding': 'gzip',
        'Content-Type': 'text/x-xml-plist'
      })
      response.end(gzipSync('<plist><string>ok</string></plist>'))
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')
    const response = await createNodeHttpClient().request({
      method: 'GET',
      url: `http://127.0.0.1:${address.port}/`
    })
    const chunks: Uint8Array[] = []
    for await (const chunk of response.body) chunks.push(chunk)
    expect(utf8Decode(Buffer.concat(chunks))).toBe(
      '<plist><string>ok</string></plist>'
    )
    expect(response.headers['content-encoding']).toBeUndefined()
  })

  it('refuses an IP-literal loopback address in public-only mode', async () => {
    const { createNodeHttpClient } = await import(
      '@desktop/main/adapters/http-client.ts'
    )
    const { createServer: createHttpServer } = await import('node:http')
    let requests = 0
    const server = createHttpServer((_request, response) => {
      requests += 1
      response.end('unreachable')
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')

    await expect(
      createNodeHttpClient({ publicOnly: true }).request({
        method: 'GET',
        url: `http://127.0.0.1:${address.port}/`
      })
    ).rejects.toMatchObject({ code: ErrorCode.Offline })
    expect(requests).toBe(0)
  })
})

describe('encrypted file secret store', () => {
  it('round-trips values through an AES-GCM file that does not contain them in clear', async () => {
    const { createEncryptedFileSecretStore } = await import(
      '@desktop/main/adapters/encrypted-file-secret-store.ts'
    )
    const { readFile } = await import('node:fs/promises')
    const dir = await mkdtemp(join(tmpdir(), 'signet-enc-'))
    try {
      const key = crypto.getRandomValues(new Uint8Array(32))
      const path = join(dir, 'secrets.enc')
      const store = createEncryptedFileSecretStore(path, async () => key)
      await store.set('apple/session/x', utf8Encode('session-token-value'))
      expect(new TextDecoder().decode(await readFile(path))).not.toContain(
        'session-token-value'
      )
      const reopened = createEncryptedFileSecretStore(path, async () => key)
      expect(
        utf8Decode((await reopened.get('apple/session/x')) ?? new Uint8Array())
      ).toBe('session-token-value')
      const wrongKey = createEncryptedFileSecretStore(path, async () =>
        crypto.getRandomValues(new Uint8Array(32))
      )
      await expect(wrongKey.get('apple/session/x')).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('encrypted file secret store, when the keychain says no', () => {
  it('asks for the key again next time, so a later Allow is used', async () => {
    const { createEncryptedFileSecretStore } = await import(
      '@desktop/main/adapters/encrypted-file-secret-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-enc-'))
    try {
      const key = crypto.getRandomValues(new Uint8Array(32))
      let asked = 0
      const store = createEncryptedFileSecretStore(
        join(dir, 'secrets.enc'),
        async () => {
          asked += 1
          if (asked === 1) throw new Error('denied')
          return key
        }
      )
      await expect(
        store.set('apple/session/x', utf8Encode('value'))
      ).rejects.toThrow('denied')
      await store.set('apple/session/x', utf8Encode('value'))
      expect(
        utf8Decode((await store.get('apple/session/x')) ?? new Uint8Array())
      ).toBe('value')
      expect(asked).toBe(2)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('file download store', () => {
  const stream = (text: string) =>
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(utf8Encode(text))
        controller.close()
      }
    })

  it('keeps only verified downloads and never leaves partial files', async () => {
    const { createFileDownloadStore } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const { readdir } = await import('node:fs/promises')
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-'))
    try {
      const store = createFileDownloadStore(dir)
      const file = await store.put(
        'sidestore/stable/0.7.0/abc/SideStore.ipa',
        stream('ok'),
        async () => {}
      )
      expect(utf8Decode(await file.slice(0, 2))).toBe('ok')
      expect(
        await store.get('sidestore/stable/0.7.0/abc/SideStore.ipa')
      ).toBeDefined()
      await expect(
        store.put('bad/../../escape', stream('no'), async () => {
          throw new Error('checksum')
        })
      ).rejects.toThrow('checksum')
      expect(await store.get('bad/../../escape')).toBeUndefined()
      const leftovers = (await readdir(dir, { recursive: true })).filter(
        (name) => String(name).includes('.partial-')
      )
      expect(leftovers).toEqual([])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('keeps interrupted partial bytes hidden, resumes them, and promotes the verified file', async () => {
    const { createFileDownloadStore } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-partial-'))
    const key = 'sidestore/stable/0.7.0/abc/SideStore.ipa'
    let sentFirstChunk = false
    const interrupted = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        if (sentFirstChunk) return
        sentFirstChunk = true
        controller.enqueue(utf8Encode('he'))
        setTimeout(() => controller.error(new Error('connection dropped')), 10)
      }
    })

    try {
      const store = createFileDownloadStore(dir)
      await expect(store.putPartial(key, interrupted, 0)).rejects.toThrow(
        'connection dropped'
      )
      expect(await store.get(key)).toBeUndefined()
      const partial = await store.partial(key)
      expect(partial).toBeDefined()
      expect(utf8Decode((await partial?.slice(0, 2)) ?? new Uint8Array())).toBe(
        'he'
      )

      await store.putPartial(key, stream('llo'), 2)
      const file = await store.completePartial(key)
      expect(utf8Decode(await file.slice(0, 5))).toBe('hello')
      expect(await store.partial(key)).toBeUndefined()
      expect(await store.get(key)).toBeDefined()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('evicts the least recently used completed entries while keeping partial and recent files', async () => {
    const { evictDownloadCache } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-evict-'))
    const now = 1_800_000_000_000
    try {
      await mkdir(join(dir, 'nested'), { recursive: true })
      const oldFile = join(dir, 'nested', 'old.ipa')
      const middleFile = join(dir, 'nested', 'middle.ipa')
      const recentFile = join(dir, 'nested', 'recent.ipa')
      const partial = join(dir, 'nested', 'large.ipa.partial')
      await writeFile(oldFile, '123456')
      await writeFile(middleFile, '12345')
      await writeFile(recentFile, '1234')
      await writeFile(partial, 'x'.repeat(100))
      await utimes(
        oldFile,
        new Date(now - 3 * 60 * 60 * 1000),
        new Date(now - 3 * 60 * 60 * 1000)
      )
      await utimes(
        middleFile,
        new Date(now - 2 * 60 * 60 * 1000),
        new Date(now - 2 * 60 * 60 * 1000)
      )
      await utimes(recentFile, new Date(now), new Date(now))
      await utimes(
        partial,
        new Date(now - 4 * 60 * 60 * 1000),
        new Date(now - 4 * 60 * 60 * 1000)
      )

      await expect(
        evictDownloadCache(dir, 10, { now, minimumAgeMs: 60 * 60 * 1000 })
      ).resolves.toEqual({
        scannedBytes: 15,
        removedFiles: 1,
        removedBytes: 6,
        failedFiles: 0
      })
      await expect(readFile(oldFile)).rejects.toThrow()
      await expect(readFile(middleFile, 'utf8')).resolves.toBe('12345')
      await expect(readFile(recentFile, 'utf8')).resolves.toBe('1234')
      await expect(readFile(partial, 'utf8')).resolves.toBe('x'.repeat(100))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('uses cache hits as recent use and protects entries an install is reading', async () => {
    const { createFileDownloadStore } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-active-'))
    try {
      const setup = createFileDownloadStore(dir)
      await setup.put('active', stream('x'.repeat(5_000_000)), async () => {})
      await setup.put('inactive', stream('12345'), async () => {})
      const store = createFileDownloadStore(dir, {
        maxBytes: 9,
        minimumEvictAgeMs: 0
      })
      const activePath = join(dir, 'active')
      const inactivePath = join(dir, 'inactive')
      const active = await store.get('active')
      expect(active).toBeDefined()
      const { stat } = await import('node:fs/promises')
      const touched = await stat(activePath)
      expect(Date.now() - touched.mtimeMs).toBeLessThan(5_000)

      const old = new Date(Date.now() - 60_000)
      const older = new Date(Date.now() - 120_000)
      await utimes(activePath, old, old)
      await utimes(inactivePath, older, older)
      const reading = active?.stream()
      expect(reading).toBeDefined()

      await store.put('new', stream('12345'), async () => {})
      await expect(readFile(activePath, 'utf8')).resolves.toBe(
        'x'.repeat(5_000_000)
      )
      await expect(readFile(inactivePath)).rejects.toThrow()
      await reading?.cancel()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('keeps a newly written entry even when it alone exceeds the soft cap', async () => {
    const { createFileDownloadStore } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-softcap-'))
    try {
      const store = createFileDownloadStore(dir, {
        maxBytes: 1,
        minimumEvictAgeMs: 0
      })

      await store.put('large', stream('12345'), async () => {})
      await expect(readFile(join(dir, 'large'), 'utf8')).resolves.toBe('12345')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('cleans stale interrupted downloads without touching fresh or completed files', async () => {
    const { cleanupInterruptedDownloads } = await import(
      '@desktop/main/adapters/file-download-store.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-dl-clean-'))
    const now = 1_800_000_000_000
    try {
      await mkdir(join(dir, 'nested'), { recursive: true })
      const oldPartial = join(dir, 'nested', 'old.ipa.partial')
      const oldTemporary = join(dir, 'nested', 'old.ipa.partial-random')
      const freshPartial = join(dir, 'nested', 'fresh.ipa.partial')
      const complete = join(dir, 'nested', 'complete.ipa')
      await writeFile(oldPartial, 'old')
      await writeFile(oldTemporary, 'old')
      await writeFile(freshPartial, 'fresh')
      await writeFile(complete, 'complete')
      const oldTime = new Date(now - 2_000)
      await utimes(oldPartial, oldTime, oldTime)
      await utimes(oldTemporary, oldTime, oldTime)
      await utimes(freshPartial, new Date(now), new Date(now))

      await expect(cleanupInterruptedDownloads(dir, 1_000, now)).resolves.toBe(
        2
      )
      await expect(readFile(oldPartial)).rejects.toThrow()
      await expect(readFile(oldTemporary)).rejects.toThrow()
      await expect(readFile(freshPartial, 'utf8')).resolves.toBe('fresh')
      await expect(readFile(complete, 'utf8')).resolves.toBe('complete')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('file download cache', () => {
  it('measures completed and hidden partial files, then clears the whole cache root', async () => {
    const { createFileDownloadCache } = await import(
      '@desktop/main/adapters/download-cache.ts'
    )
    const dir = await mkdtemp(join(tmpdir(), 'signet-cache-'))
    try {
      await mkdir(join(dir, 'nested'), { recursive: true })
      await writeFile(join(dir, 'nested', 'complete.ipa'), '1234')
      await writeFile(join(dir, 'nested', 'part.ipa.partial'), '12')
      const cache = createFileDownloadCache(dir)

      await expect(cache.stats()).resolves.toEqual({ bytes: 6, files: 2 })
      await expect(cache.clear()).resolves.toEqual({ bytes: 6, files: 2 })
      await expect(cache.stats()).resolves.toEqual({ bytes: 0, files: 0 })
      await expect(
        readFile(join(dir, 'nested', 'complete.ipa'))
      ).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('answers an empty cache when the directory does not exist yet', async () => {
    const { createFileDownloadCache } = await import(
      '@desktop/main/adapters/download-cache.ts'
    )
    const dir = join(tmpdir(), `signet-cache-missing-${Date.now()}`)
    const cache = createFileDownloadCache(dir)

    await expect(cache.stats()).resolves.toEqual({ bytes: 0, files: 0 })
    await expect(cache.clear()).resolves.toEqual({ bytes: 0, files: 0 })
  })
})
