import { describe, expect, it } from 'vitest'

import { decodeUrlComponent } from '@kernel/urls/percent.ts'

describe('decodeUrlComponent', () => {
  it('decodes a valid escape and leaves ordinary text alone', () => {
    expect(decodeUrlComponent('My%20App.ipa')).toBe('My App.ipa')
    expect(decodeUrlComponent('App.ipa')).toBe('App.ipa')
  })

  it('returns undefined instead of throwing for malformed escapes', () => {
    expect(decodeUrlComponent('%zz.ipa')).toBeUndefined()
    expect(decodeUrlComponent('%E0%A4%A.ipa')).toBeUndefined()
  })
})
