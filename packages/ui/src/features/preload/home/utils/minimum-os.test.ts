import { describe, expect, it } from 'vitest'

import {
  isVersionBelow,
  minimumOsOf,
  unmetMinimumOs
} from '@ui/features/preload/home/utils/minimum-os.ts'

describe('minimum OS versions', () => {
  it('compares dotted versions numerically, not alphabetically', () => {
    expect(isVersionBelow('15.9', '16.0')).toBe(true)
    expect(isVersionBelow('16.0', '15.9')).toBe(false)
    expect(isVersionBelow('17.4', '17.4')).toBe(false)
    expect(isVersionBelow('17.4', '17.4.1')).toBe(true)
  })

  it('uses the catalog minimum before a source version minimum', () => {
    expect(
      minimumOsOf({
        catalogApp: { minimumIos: '16.0' },
        sourceApp: { versions: [{ minOsVersion: '15.0' }] }
      } as never)
    ).toBe('16.0')
  })

  it('reports only a known unmet requirement', () => {
    expect(unmetMinimumOs('17.4', '17.3')).toBe('17.4')
    expect(unmetMinimumOs('17.4', '17.5')).toBeUndefined()
    expect(unmetMinimumOs(undefined, '17.3')).toBeUndefined()
    expect(unmetMinimumOs('17.4', undefined)).toBeUndefined()
  })
})
