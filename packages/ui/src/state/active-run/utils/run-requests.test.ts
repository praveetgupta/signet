import { describe, expect, it, vi } from 'vitest'

import type { EngineClient } from '@signet/rpc'
import type { RunRequest } from '@ui/state/active-run/types.ts'
import {
  launchRun,
  patchedRequest
} from '@ui/state/active-run/utils/run-requests.ts'

describe('launchRun', () => {
  it("passes a customized SideStore's identity choices to its repair", () => {
    const repairSideStore = vi.fn()
    const customize = {
      bundleId: 'dev.signet.my-store',
      displayName: 'My SideStore'
    }
    const request: RunRequest = {
      kind: 'sidestore',
      input: {
        udid: 'udid',
        accountId: 'account',
        variant: 'sidestore'
      },
      repair: {
        bundleId: customize.bundleId,
        customize,
        reinstall: true,
        profile: false,
        pairing: false
      }
    }

    launchRun({ repairSideStore } as unknown as EngineClient, request, {})

    expect(repairSideStore).toHaveBeenCalledWith(
      expect.objectContaining({ bundleId: customize.bundleId, customize }),
      {}
    )
  })
})

describe('patchedRequest', () => {
  const originalSource = {
    kind: 'catalog' as const,
    appId: 'feather',
    customize: { displayName: 'Mine' }
  }
  const failedSource = {
    kind: 'url' as const,
    url: 'https://example.com/old.ipa',
    replaces: 'com.example.old'
  }
  const replacement = {
    kind: 'file' as const,
    fileId: '/Users/you/new.ipa',
    replaces: 'com.example.old'
  }
  const request: Extract<RunRequest, { kind: 'apps' }> = {
    kind: 'apps',
    input: {
      udid: 'udid',
      accountId: 'account',
      apps: [originalSource, failedSource]
    },
    apps: [
      { name: 'Feather', version: '2.0', source: originalSource },
      {
        name: 'Old',
        version: '1.0',
        source: failedSource,
        replaces: 'com.example.old',
        customize: { bundleId: 'dev.signet.custom' },
        save: true,
        refresh: 'profile'
      }
    ]
  }

  it('replaces only the failed app source and drops the version the old file reported', () => {
    const patched = patchedRequest(request, {
      teamId: 'team',
      replaceApp: { index: 1, source: replacement, name: 'New' }
    })
    if (patched.kind !== 'apps') throw new Error('expected an apps request')

    expect(patched.input.teamId).toBe('team')
    expect(patched.input.apps).toEqual([originalSource, replacement])
    expect(patched.apps[0]).toEqual(request.apps[0])
    expect(patched.apps[1]).toEqual({
      name: 'New',
      version: undefined,
      source: replacement,
      replaces: 'com.example.old',
      customize: { bundleId: 'dev.signet.custom' },
      save: true,
      refresh: 'profile'
    })
  })

  it('leaves the sources alone when the failed app cannot be identified', () => {
    const patched = patchedRequest(request, {
      replaceApp: { index: 8, source: replacement, name: 'New' }
    })
    if (patched.kind !== 'apps') throw new Error('expected an apps request')

    expect(patched.input.apps).toEqual([originalSource, failedSource])
    expect(patched.apps).toEqual(request.apps)
  })
})
