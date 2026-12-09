import { describe, expect, it } from 'vitest'

import { toAppSource } from '@rpc/application/server/inputs.ts'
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
})
