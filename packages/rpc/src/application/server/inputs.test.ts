import { describe, expect, it } from 'vitest'

import { toAppSource } from '@rpc/application/server/inputs.ts'
import { ipaSourceSchema } from '@rpc/domain/protocol/inputs.ts'
import type { Engine } from '@signet/installer'
import { bytesFileSource } from '@signet/kernel'

describe('toAppSource', () => {
  it('uses a link query for its download but drops it from the remembered origin', async () => {
    const source = await toAppSource(
      {
        kind: 'url',
        url: 'https://example.com/apps/App.ipa?token=secret#fragment'
      },
      {
        resolveIpa: async () => bytesFileSource('App.ipa', new Uint8Array()),
        engine: {} as Engine,
        udid: 'udid'
      },
      new AbortController().signal
    )

    expect(source).toMatchObject({
      kind: 'file',
      origin: { kind: 'url', url: 'https://example.com/apps/App.ipa' }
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
        resolveIpa: async () => bytesFileSource('App.ipa', new Uint8Array()),
        engine: {} as Engine,
        udid: 'udid'
      },
      new AbortController().signal
    )

    expect(source).toMatchObject({
      kind: 'file',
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
