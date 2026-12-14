import { describe, expect, it } from 'vitest'

import {
  catalogAppIdOf,
  catalogReviewFactsFor
} from '@installer/application/catalog-source.ts'
import type { AppSource } from '@installer/domain/types.ts'
import type { Catalog } from '@signet/catalog'
import { ErrorCode, SignetError } from '@signet/kernel'

const catalog = (extensionsRequired: boolean, increasedMemoryLimit = false) =>
  ({
    app: async (appId: string) => {
      if (appId === 'removed')
        throw new SignetError(ErrorCode.ReleaseSourceGone, {
          message: 'removed from the catalog'
        })

      return { extensionsRequired, increasedMemoryLimit }
    }
  }) as unknown as Catalog

const installedFrom = (appId: string): AppSource =>
  ({
    kind: 'installed',
    record: { origin: { kind: 'catalog', appId } }
  }) as unknown as AppSource

describe('catalog source facts', () => {
  it('follows a refresh back to its original catalog app', () => {
    expect(catalogAppIdOf(installedFrom('code'))).toBe('code')
    expect(catalogAppIdOf({ kind: 'catalog', appId: 'code' })).toBe('code')
  })

  it('reads the extension-stripping and memory reviews for catalog apps and refreshes', async () => {
    await expect(
      catalogReviewFactsFor(catalog(true), { kind: 'catalog', appId: 'code' })
    ).resolves.toEqual({
      extensionsRequired: true,
      increasedMemoryLimit: false
    })
    await expect(
      catalogReviewFactsFor(catalog(false, true), installedFrom('reynard'))
    ).resolves.toEqual({
      extensionsRequired: false,
      increasedMemoryLimit: true
    })
  })

  it('does not block refreshing an app later removed from the catalog', async () => {
    await expect(
      catalogReviewFactsFor(catalog(false, true), installedFrom('removed'))
    ).resolves.toEqual({
      extensionsRequired: false,
      increasedMemoryLimit: false
    })
  })
})
