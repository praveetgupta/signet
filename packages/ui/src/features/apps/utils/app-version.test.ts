import { describe, expect, it } from 'vitest'

import { displayVersionOf } from '@ui/features/apps/utils/app-version.ts'

describe('displayVersionOf', () => {
  it('shows the catalog release when bundle numbering uses another scheme', () => {
    expect(
      displayVersionOf({ version: '20000.0.0', releaseVersion: 'v2.0' })
    ).toBe('v2.0')
  })

  it('keeps the bundle version when the release tag is only the rolling channel name', () => {
    expect(
      displayVersionOf({ version: '3.8.15', releaseVersion: 'nightly' })
    ).toBe('3.8.15')
    expect(
      displayVersionOf({ version: '3.8.15', releaseVersion: 'stable' })
    ).toBe('3.8.15')
  })

  it('keeps the bundle version without a catalog release', () => {
    expect(displayVersionOf({ version: '2.4.1' })).toBe('2.4.1')
  })
})
