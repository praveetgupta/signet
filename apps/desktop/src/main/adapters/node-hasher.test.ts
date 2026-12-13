import { describe, expect, it } from 'vitest'

import { createNodeHasher } from '@desktop/main/adapters/node-hasher.ts'
import { toHex, utf8Encode } from '@signet/kernel'

describe('createNodeHasher', () => {
  it('matches the well-known SHA digests and streams incrementally', async () => {
    const hasher = createNodeHasher()
    const hello = utf8Encode('hello')
    expect(toHex(await hasher.digest('sha256', hello))).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'
    )

    const incremental = hasher.create?.('sha256')
    incremental?.update(utf8Encode('hel'))
    incremental?.update(utf8Encode('lo'))
    expect(toHex(incremental?.digest() ?? new Uint8Array())).toBe(
      toHex(await hasher.digest('sha256', hello))
    )
  })
})
