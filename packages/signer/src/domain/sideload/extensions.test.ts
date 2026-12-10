import { describe, expect, it } from 'vitest'

import { isOptionalExtension } from '@signer/domain/sideload/extensions.ts'

describe('isOptionalExtension', () => {
  it('marks plug-ins outside a nested app removable, but not a Watch app extension', () => {
    expect(
      isOptionalExtension({ kind: 'appex', path: 'PlugIns/Share.appex' })
    ).toBe(true)
    expect(isOptionalExtension({ kind: 'appex', path: 'Share.appex' })).toBe(
      true
    )
    expect(
      isOptionalExtension({
        kind: 'appex',
        path: 'Watch/WatchApp.app/PlugIns/WatchExtension.appex'
      })
    ).toBe(false)
    expect(
      isOptionalExtension({
        kind: 'watch-app',
        path: 'Watch/WatchApp.app'
      })
    ).toBe(false)
    expect(
      isOptionalExtension({
        kind: 'framework',
        path: 'Frameworks/Helper.framework'
      })
    ).toBe(false)
  })
})
