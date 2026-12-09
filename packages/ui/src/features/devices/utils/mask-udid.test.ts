import { describe, expect, it } from 'vitest'

import { maskUdid } from '@ui/features/devices/utils/mask-udid.ts'

describe('maskUdid', () => {
  it('keeps only the first and last four characters of a long UDID', () => {
    expect(maskUdid('00008140-0011223344556677')).toBe('0000…6677')
  })

  it('masks a short identifier completely', () => {
    expect(maskUdid('12345678')).toBe('••••')
  })
})
