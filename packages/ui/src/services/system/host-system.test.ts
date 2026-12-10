import { describe, expect, it } from 'vitest'

import { hostSystem } from '@ui/services/system/host-system.ts'

describe('hostSystem', () => {
  it('recognizes Windows, Linux and macOS browser user agents', () => {
    expect(hostSystem('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(
      'windows'
    )
    expect(hostSystem('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux')
    expect(hostSystem('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')).toBe(
      'mac'
    )
  })

  it('does not call Android desktop Linux', () => {
    expect(hostSystem('Mozilla/5.0 (Linux; Android 15)')).toBe('mac')
  })
})
