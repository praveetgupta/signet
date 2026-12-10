import { describe, expect, it, vi } from 'vitest'

import { toAppSource } from '@rpc/application/server/inputs.ts'
import { ipaSourceSchema } from '@rpc/domain/protocol/inputs.ts'
import type { Engine } from '@signet/installer'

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
})
