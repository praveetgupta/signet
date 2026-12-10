import { describe, expect, it } from 'vitest'

import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { copySuggestion } from '@ui/features/preload/home/utils/copy-suggestion.ts'
import type { InstallPlan } from '@ui/services/engine/types.ts'

const row = (
  main: string,
  nested: readonly string[] = [],
  id = 'app-1'
): PreloadRow =>
  ({
    item: {
      id,
      label: 'Game.ipa',
      source: { kind: 'file' as const, fileId: '/a/Game.ipa' }
    },
    status: 'ready',
    plan: {
      team: { id: 'TEAMID1234', name: 'Me', isFree: true },
      inspection: {
        app: {
          identifier: 'dev.example.Game',
          name: 'Game',
          version: '1.0'
        },
        nested: []
      },
      identity: {
        newMainBundleId: main,
        bundles: [
          { identifier: main, name: 'Game' },
          ...nested.map((identifier) => ({ identifier, name: 'Nested' }))
        ]
      }
    } as unknown as InstallPlan
  }) as PreloadRow

const copyName = (name: string) => `${name} copy`

describe('copySuggestion', () => {
  it('suggests a copy name and the first free copy identifier', () => {
    const original = row('dev.example.Game.TEAMID1234')

    expect(copySuggestion(original, [original], copyName)).toEqual({
      displayName: 'Game copy',
      bundleId: 'dev.example.Game.TEAMID1234.copy'
    })
  })

  it('numbers the identifier when another copy already uses the first one', () => {
    const original = row('dev.example.Game.TEAMID1234')
    const copy = row('dev.example.Game.TEAMID1234.copy', [], 'app-2')

    expect(copySuggestion(original, [original, copy], copyName)?.bundleId).toBe(
      'dev.example.Game.TEAMID1234.copy2'
    )
  })

  it('numbers the next copy when duplicating a copy', () => {
    const original = row('dev.example.Game.TEAMID1234')
    const copy = row('dev.example.Game.TEAMID1234.copy', [], 'app-2')

    expect(copySuggestion(copy, [original, copy], copyName)?.bundleId).toBe(
      'dev.example.Game.TEAMID1234.copy2'
    )
  })

  it('does not suggest a main identifier whose extension collides with another row', () => {
    const base = 'dev.example.Game.TEAMID1234'
    const original = row(base, [`${base}.share`])
    const other = row(`${base}.copy.share`, [], 'app-2')

    expect(
      copySuggestion(original, [original, other], copyName)?.bundleId
    ).toBe(`${base}.copy2`)
  })
})
