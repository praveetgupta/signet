import { promises as dns } from 'node:dns'
import { createServer, type Server } from 'node:http'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { usePublicLookup } from '@desktop/main/adapters/http/send.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import { ErrorCode, utf8Decode } from '@signet/kernel'

const servers: Server[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

describe('usePublicLookup', () => {
  it('filters every host in strict public-only mode', () => {
    expect(usePublicLookup(true, '127.0.0.1')).toBe(true)
    expect(usePublicLookup(true, 'example.com')).toBe(true)
  })

  it('filters only public-looking hosts in public-hosts mode', () => {
    expect(usePublicLookup('public-hosts', 'ani.sidestore.io')).toBe(true)
    expect(usePublicLookup('public-hosts', 'sidecar.local')).toBe(false)
    expect(usePublicLookup('public-hosts', '127.0.0.1')).toBe(false)
  })

  it('does not filter by default or when disabled', () => {
    expect(usePublicLookup(undefined, 'example.com')).toBe(false)
    expect(usePublicLookup(false, 'example.com')).toBe(false)
  })
})

describe('public-hosts HTTP mode', () => {
  it('resolves a public-looking host through the public-IP filter', async () => {
    const lookup = vi
      .spyOn(dns, 'lookup')
      .mockImplementation((() =>
        Promise.resolve([{ address: '127.0.0.1', family: 4 }])) as never)
    try {
      await expect(
        createNodeHttpClient({ publicOnly: 'public-hosts' }).request({
          method: 'GET',
          url: 'http://public.example/'
        })
      ).rejects.toMatchObject({ code: ErrorCode.Offline })
      expect(lookup).toHaveBeenCalled()
    } finally {
      lookup.mockRestore()
    }
  })

  it('keeps an explicit loopback endpoint reachable', async () => {
    const server = createServer((_request, response) => response.end('ok'))
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no port')

    const response = await createNodeHttpClient({
      publicOnly: 'public-hosts'
    }).request({
      method: 'GET',
      url: `http://127.0.0.1:${address.port}/`
    })
    const chunks: Uint8Array[] = []
    for await (const chunk of response.body) chunks.push(chunk)

    expect(utf8Decode(Buffer.concat(chunks))).toBe('ok')
  })
})
