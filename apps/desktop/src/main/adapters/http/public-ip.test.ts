/* eslint-disable sonarjs/no-hardcoded-ip -- representative addresses are the behavior under test */
import { describe, expect, it } from 'vitest'

import {
  createPublicLookup,
  isPublicIp,
  isPublicNetworkHost,
  publicLookup,
  urlIpLiteral
} from '@desktop/main/adapters/http/public-ip.ts'

describe('public IP filtering', () => {
  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '2607:f8b0::1',
    '::ffff:8.8.8.8',
    '64:ff9b::808:808'
  ])('allows public address %s', (address) => {
    expect(isPublicIp(address)).toBe(true)
  })

  it.each([
    'not-an-address',
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.1.1',
    '172.16.0.1',
    '192.0.2.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fe80::1',
    'fc00::1',
    'ff00::1',
    '2001:db8::1',
    '2002:808:808::1',
    '2001::1',
    '::ffff:192.168.1.1',
    '64:ff9b::a00:1',
    '64:ff9b::7f00:1'
  ])('refuses non-public address %s', (address) => {
    expect(isPublicIp(address)).toBe(false)
  })

  it('recognizes URL IP literals, including bracketed IPv6', () => {
    expect(urlIpLiteral('127.0.0.1')).toBe('127.0.0.1')
    expect(urlIpLiteral('[::1]')).toBe('::1')
    expect(urlIpLiteral('example.com')).toBeUndefined()
  })

  it.each([
    'ani.sidestore.io',
    'ani.example.com.',
    '8.8.8.8',
    '[2607:f8b0::1]'
  ])('treats public-looking host %s as public-filtered', (host) => {
    expect(isPublicNetworkHost(host)).toBe(true)
  })

  it.each([
    'localhost',
    'SIDECAR.LOCAL',
    'sidecar.local',
    'nas.internal',
    'router.lan',
    'gateway.home.arpa',
    'intranet',
    '127.0.0.1',
    '192.168.1.20',
    '[::1]',
    '[fd00::1]'
  ])('keeps explicit local host %s unfiltered', (host) => {
    expect(isPublicNetworkHost(host)).toBe(false)
  })

  it('keeps only public answers in resolver order', async () => {
    const lookup = createPublicLookup(async () => [
      { address: '10.0.0.1', family: 4 },
      { address: '8.8.8.8', family: 4 },
      { address: 'fe80::1', family: 6 },
      { address: '2607:f8b0::1', family: 6 }
    ])
    const one = await new Promise<{
      error: NodeJS.ErrnoException | null
      address: string | unknown[]
      family?: number | undefined
    }>((resolve) => {
      lookup('example.test', {}, (error, address, family) => {
        resolve({ error, address, family })
      })
    })

    expect(one.error).toBeNull()
    expect(one.address).toBe('8.8.8.8')
    expect(one.family).toBe(4)

    const all = await new Promise<{
      error: NodeJS.ErrnoException | null
      address: string | { address: string }[]
    }>((resolve) => {
      lookup('example.test', { all: true }, (error, address) => {
        resolve({ error, address })
      })
    })

    expect(all.error).toBeNull()
    expect(
      Array.isArray(all.address)
        ? all.address.map(({ address }) => address)
        : []
    ).toEqual(['8.8.8.8', '2607:f8b0::1'])
  })

  it('refuses localhost when every answer is local', async () => {
    const result = await new Promise<{
      error: NodeJS.ErrnoException | null
      addresses: string | unknown[]
    }>((resolve) => {
      publicLookup('localhost', {}, (error, addresses) => {
        resolve({ error, addresses })
      })
    })

    expect(result.error?.code).toBe('EHOSTUNREACH')
  })
})
