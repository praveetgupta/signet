import { createHash } from 'node:crypto'
import dns, { promises as dnsPromises } from 'node:dns'
import { createServer, type Server } from 'node:http'
import type { Socket } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createWebSocketFactory } from '@desktop/main/adapters/web-socket.ts'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

const servers: Server[] = []
const sockets = new Set<Socket>()
afterEach(() => {
  for (const socket of sockets) socket.destroy()
  sockets.clear()
  for (const server of servers.splice(0)) server.close()
})

const startWebSocketServer = async (): Promise<number> => {
  const server = createServer()
  server.on('connection', (socket: Socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  server.on('upgrade', (request, socket: Socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    const key = request.headers['sec-websocket-key']
    if (typeof key !== 'string') {
      socket.destroy()
      return
    }
    // eslint-disable-next-line sonarjs/hashing -- RFC 6455 requires SHA-1 for the opening handshake
    const accept = createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    )
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no port')

  return address.port
}

describe('WebSocket adapter', () => {
  it('connects to an explicit loopback anisette server', async () => {
    const port = await startWebSocketServer()
    const socket = createWebSocketFactory()(
      `ws://127.0.0.1:${port}/v3/provisioning_session`
    )

    let opened = false
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => {
        opened = true
        resolve()
      }
      socket.onerror = () => reject(new Error('WebSocket did not open'))
    })
    socket.close()

    expect(opened).toBe(true)
  })

  it('does not connect when a public-looking host resolves only to loopback', async () => {
    const port = await startWebSocketServer()
    const callbackLookup = vi.spyOn(dns, 'lookup').mockImplementation(((
      ...args: unknown[]
    ) => {
      const callback = args.find((arg) => typeof arg === 'function') as (
        error: NodeJS.ErrnoException | null,
        address: string,
        family: number
      ) => void
      queueMicrotask(() => callback(null, '127.0.0.1', 4))
    }) as never)
    const promiseLookup = vi
      .spyOn(dnsPromises, 'lookup')
      .mockImplementation((() =>
        Promise.resolve([{ address: '127.0.0.1', family: 4 }])) as never)
    try {
      const socket = createWebSocketFactory()(
        `ws://public.example:${port}/v3/provisioning_session`
      )
      const outcome = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), 2_000)
        const finish = (value: string) => {
          clearTimeout(timer)
          resolve(value)
        }
        socket.onopen = () => finish('open')
        socket.onerror = () => finish('error')
        socket.onclose = () => finish('close')
      })
      socket.close()

      expect(outcome).not.toBe('open')
      expect(promiseLookup).toHaveBeenCalled()
      expect(callbackLookup).not.toHaveBeenCalled()
    } finally {
      callbackLookup.mockRestore()
      promiseLookup.mockRestore()
    }
  })
})
