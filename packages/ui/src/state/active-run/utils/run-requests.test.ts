import { describe, expect, it, vi } from 'vitest'

import type { EngineClient } from '@signet/rpc'
import type { RunRequest } from '@ui/state/active-run/types.ts'
import { launchRun } from '@ui/state/active-run/utils/run-requests.ts'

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
