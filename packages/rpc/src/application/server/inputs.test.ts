import { describe, expect, it, vi } from 'vitest'

import { toAppSource } from '@rpc/application/server/inputs.ts'
import { ipaSourceSchema } from '@rpc/domain/protocol/inputs.ts'
import type { Engine } from '@signet/installer'
import { bytesFileSource } from '@signet/kernel'

describe('toAppSource', () => {
  it('carries a direct link into the Engine without downloading it at the rpc boundary', async () => {
    const resolveIpa = vi.fn()
    const url = 'https://example.com/apps/App.ipa?token=secret#fragment'
    const source = await toAppSource(
      { kind: 'url', url, sha256: 'a'.repeat(64), version: '1.2' },
      {
        resolveIpa,
        engine: {} as Engine,
        udid: 'udid'
      },
      new AbortController().signal
    )

    expect(resolveIpa).not.toHaveBeenCalled()
    expect(source).toEqual({
      kind: 'url',
      url,
      sha256: 'a'.repeat(64),
      version: '1.2'
    })
  })

  it('keeps a replacement file’s required version on the Engine source', async () => {
    const input = {
      kind: 'file' as const,
      fileId: '/Users/you/App.ipa',
      replaces: 'com.example.app',
      version: '2.0'
    }
    expect(ipaSourceSchema.parse(input)).toMatchObject({ version: '2.0' })

    const source = await toAppSource(
      input,
      {
        resolveIpa: vi.fn(async () =>
          bytesFileSource('App.ipa', new Uint8Array())
        ),
        engine: {} as Engine,
        udid: 'udid'
      },
      new AbortController().signal
    )

    expect(source).toMatchObject({
      kind: 'file',
      replaces: 'com.example.app',
      version: '2.0'
    })
  })

  it('keeps exact advanced identity choices on the Engine source', async () => {
    const source = await toAppSource(
      {
        kind: 'url',
        url: 'https://example.com/apps/App.ipa',
        customize: {
          displayName: 'Custom App',
          bundleId: 'dev.signet.custom',
          stripExtensions: true
        }
      },
      {
        resolveIpa: vi.fn(),
        engine: {} as Engine,
        udid: 'udid'
      },
      new AbortController().signal
    )

    expect(source).toMatchObject({
      kind: 'url',
      customize: {
        displayName: 'Custom App',
        bundleId: 'dev.signet.custom',
        stripExtensions: true
      }
    })
  })

  it('rejects malformed advanced identities at the rpc boundary', () => {
    for (const customize of [
      { bundleId: 'not-a-bundle-id' },
      { bundleId: 'bad..example.com' },
      { bundleId: '-bad.example.com' },
      { displayName: 'bad\nname' }
    ])
      expect(
        ipaSourceSchema.safeParse({
          kind: 'url',
          url: 'https://example.com/App.ipa',
          customize
        }).success
      ).toBe(false)
  })

  it('rejects local-network and otherwise non-public direct links at the rpc boundary', () => {
    for (const url of [
      'https://192.168.1.10/App.ipa',
      'https://localhost/App.ipa',
      'https://nas.local/App.ipa',
      'https://example.com:4443/App.ipa',
      'https://user:secret@example.com/App.ipa'
    ])
      expect(ipaSourceSchema.safeParse({ kind: 'url', url }).success).toBe(
        false
      )
  })
})
