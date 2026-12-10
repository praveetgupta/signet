import { describe, expect, it } from 'vitest'

import {
  replacementFacts,
  withCustomization
} from '@ui/features/apps/hooks/use-app-actions.ts'
import type { AppView } from '@ui/features/apps/types.ts'

const viewWith = (customize: {
  readonly displayName?: string
  readonly bundleId?: string
  readonly stripExtensions?: boolean
}) =>
  ({
    app: {
      bundleId: customize.bundleId ?? 'com.example.app.TEAMID',
      record: { customize },
      marker: undefined
    }
  }) as unknown as AppView

describe('withCustomization', () => {
  it('keeps the installed identity on catalog and link reinstalls', () => {
    const customize = {
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom',
      stripExtensions: true
    }
    const view = viewWith(customize)

    expect(
      withCustomization({ kind: 'catalog', appId: 'example' }, view)
    ).toEqual({ kind: 'catalog', appId: 'example', customize })
    expect(
      withCustomization({ kind: 'url', url: 'https://example.com/a.ipa' }, view)
    ).toEqual({ kind: 'url', url: 'https://example.com/a.ipa', customize })
  })

  it('leaves a kept-copy source for the Engine record to describe', () => {
    const view = viewWith({ bundleId: 'dev.signet.custom' })

    expect(
      withCustomization(
        { kind: 'installed', bundleId: 'dev.signet.custom' },
        view
      )
    ).toEqual({ kind: 'installed', bundleId: 'dev.signet.custom' })
  })

  it('carries the original identity forward for replacing a kept copy', () => {
    const customize = { bundleId: 'dev.signet.custom' }
    const view = {
      app: {
        bundleId: 'dev.signet.custom',
        record: { originalBundleId: 'com.example.original', customize },
        marker: { originalBundleId: 'com.example.wrong' }
      }
    } as unknown as AppView

    expect(replacementFacts(view)).toEqual({
      replaces: 'com.example.original',
      customize
    })
  })
})
