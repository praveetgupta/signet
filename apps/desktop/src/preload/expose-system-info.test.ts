import { describe, expect, it } from 'vitest'

import { systemDetailOf } from '@desktop/preload/expose-system-info.ts'

describe('systemDetailOf', () => {
  it('uses the host OS family and version without architecture guesses', () => {
    expect(systemDetailOf({ platform: 'darwin', version: '26.1' })).toBe(
      'macOS 26.1'
    )
    expect(systemDetailOf({ platform: 'win32', version: '10.0.26200' })).toBe(
      'Windows 10.0.26200'
    )
  })

  it('falls back to the OS family when no version is available', () => {
    expect(systemDetailOf({ platform: 'linux' })).toBe('Linux')
  })

  it('cleans control whitespace and bounds defensive report text', () => {
    expect(
      systemDetailOf({ platform: 'linux', version: ' 6.17.0\n8-generic  ' })
    ).toBe('Linux 6.17.0 8-generic')
    expect(
      systemDetailOf({ platform: 'linux', version: 'x'.repeat(200) })
    ).toHaveLength(80)
  })
})
