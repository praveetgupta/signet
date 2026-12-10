import { describe, expect, it } from 'vitest'

import { isSideStore } from '@ui/features/repair/utils/is-sidestore.ts'

describe('isSideStore', () => {
  it('knows a customized SideStore by the original bundle ID in its marker or record', () => {
    expect(
      isSideStore({
        bundleId: 'dev.signet.my-store',
        marker: { originalBundleId: 'com.SideStore.SideStore' }
      })
    ).toBe(true)
    expect(
      isSideStore({
        bundleId: 'dev.signet.my-store',
        record: { originalBundleId: 'com.SideStore.SideStore' }
      })
    ).toBe(true)
    expect(isSideStore({ bundleId: 'dev.signet.my-store' })).toBe(false)
  })
})
