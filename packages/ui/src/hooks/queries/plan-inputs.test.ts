import { describe, expect, it } from 'vitest'

import type { RemotePlanInstallInput } from '@signet/rpc'
import { planDownloadKey } from '@ui/hooks/queries/plan-downloads.ts'
import { dedupePlanInputs } from '@ui/hooks/queries/plan-inputs.ts'
import type { InstallCustomization } from '@ui/services/engine/types.ts'

const urlInput = (
  url: string,
  customize?: InstallCustomization
): RemotePlanInstallInput => ({
  udid: 'device-1',
  accountId: 'account-1',
  source: { kind: 'url', url, ...(customize ? { customize } : {}) }
})

describe('dedupePlanInputs', () => {
  it('shares structurally identical inputs regardless of object identity or key order', () => {
    const first = urlInput('https://example.com/game.ipa')
    const second = {
      source: {
        url: 'https://example.com/game.ipa',
        kind: 'url'
      },
      accountId: 'account-1',
      udid: 'device-1'
    } satisfies RemotePlanInstallInput

    expect(dedupePlanInputs([first, undefined, second])).toEqual({
      inputs: [first],
      indexes: [0, -1, 0]
    })
    expect(planDownloadKey(first)).toBe(planDownloadKey(second))
  })

  it('keeps differently customized rows independent', () => {
    const original = urlInput('https://example.com/game.ipa')
    const copy = urlInput('https://example.com/game.ipa', {
      bundleId: 'dev.example.Game.copy'
    })
    const sameCopy = urlInput('https://example.com/game.ipa', {
      bundleId: 'dev.example.Game.copy'
    })

    expect(dedupePlanInputs([original, copy, sameCopy])).toEqual({
      inputs: [original, copy],
      indexes: [0, 1, 1]
    })
    expect(planDownloadKey(original)).not.toBe(planDownloadKey(copy))
    expect(planDownloadKey(copy)).toBe(planDownloadKey(sameCopy))
  })
})
