import { describe, expect, it } from 'vitest'

import {
  catalogAppIdOf,
  extensionsRequiredFor
} from '@installer/application/catalog-source.ts'
import type { AppSource } from '@installer/domain/types.ts'
import type { Catalog } from '@signet/catalog'
import { ErrorCode, SignetError } from '@signet/kernel'

const catalog = (extensionsRequired: boolean) =>
  ({
    app: async (appId: string) => {
      if (appId === 'removed')
        throw new SignetError(ErrorCode.ReleaseSourceGone, {
          message: 'removed from the catalog'
        })

      return { extensionsRequired }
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

  it('reads the extension-stripping review for catalog apps and refreshes', async () => {
    await expect(
      extensionsRequiredFor(catalog(true), { kind: 'catalog', appId: 'code' })
    ).resolves.toBe(true)
    await expect(
      extensionsRequiredFor(catalog(true), installedFrom('code'))
    ).resolves.toBe(true)
  })

  it('does not block refreshing an app later removed from the catalog', async () => {
    await expect(
      extensionsRequiredFor(catalog(true), installedFrom('removed'))
    ).resolves.toBe(false)
  })
})
