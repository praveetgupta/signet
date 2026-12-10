import { describe, expect, it } from 'vitest'

import {
  customizationProblems,
  normalizeCustomization
} from '@ui/features/preload/home/utils/customization.ts'

describe('customization', () => {
  it('trims choices and treats empty fields as the default', () => {
    expect(normalizeCustomization(' ', '')).toBeUndefined()
    expect(
      normalizeCustomization('  Custom App  ', ' dev.signet.custom ', true)
    ).toEqual({
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom',
      stripExtensions: true
    })
    expect(normalizeCustomization('', '', true)).toEqual({
      stripExtensions: true
    })
  })

  it('validates names and complete bundle identifiers like the rpc boundary', () => {
    expect(customizationProblems('', 'dev.signet.custom')).toEqual({})
    expect(customizationProblems('', 'dev.example.MyApp')).toEqual({})
    expect(customizationProblems('bad\nname', '').displayName).toBe(
      'preload.customize.invalidName'
    )
    for (const bundleId of [
      'not-a-bundle-id',
      'bad..example.com',
      '-bad.example.com',
      'bad-.example.com',
      `dev.${'x'.repeat(160)}`
    ])
      expect(customizationProblems('', bundleId).bundleId).toBe(
        'preload.customize.invalidBundle'
      )
  })
})
