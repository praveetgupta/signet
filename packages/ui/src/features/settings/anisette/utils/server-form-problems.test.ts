import { describe, expect, it } from 'vitest'

import { serverFormProblems } from '@ui/features/settings/anisette/utils/server-form-problems.ts'

describe('serverFormProblems', () => {
  it('rejects a query or fragment in a server base address', () => {
    for (const address of [
      'https://ani.example/?v=3',
      'https://ani.example/#v3'
    ])
      expect(serverFormProblems('Mine', address, [])).toMatchObject({
        address: 'settings.anisette.dialog.addressInvalid'
      })
  })

  it('keeps an explicit local plain-HTTP server valid', () => {
    expect(
      serverFormProblems('Mine', 'http://127.0.0.1:6969', []).address
    ).toBeUndefined()
  })
})
