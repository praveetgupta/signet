import { describe, expect, it } from 'vitest'

import { catalogDetailKeys } from '@ui/features/preload/home/constants.ts'
import en from '@ui/locales/en.json'

describe('catalogDetailKeys', () => {
  it('wires every localized catalog detail instead of leaving it unreachable', () => {
    const localized = Object.keys(en.preload.catalogDetails)
    const wired = Object.values(catalogDetailKeys).map((key) =>
      key.replace('preload.catalogDetails.', '')
    )

    expect(wired.sort()).toEqual(localized.sort())
  })
})
