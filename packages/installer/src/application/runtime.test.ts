import { describe, expect, it, vi } from 'vitest'

import { createFlowRuntime } from '@installer/application/runtime.ts'
import type { InstallerDeps } from '@installer/types.ts'
import type { AppleSession } from '@signet/apple'
import { silentLogger } from '@signet/kernel'

const session: AppleSession = {
  appleId: 'someone@example.com',
  adsid: 'adsid',
  idmsToken: 'token',
  sessionKey: new Uint8Array([1]),
  cookie: new Uint8Array([2]),
  anisetteServer: 'server'
}

describe('flow runtime cancellation', () => {
  it('scopes resume and developer services to the runtime signal', async () => {
    const controller = new AbortController()
    const resume = vi.fn(async () => ({ kind: 'signed_in' as const, session }))
    const developer = vi.fn(() => ({}))
    const deps = {
      apple: { resume, developer },
      logger: silentLogger
    } as unknown as InstallerDeps
    const runtime = createFlowRuntime(deps, { signal: controller.signal })

    await runtime.developer('account')

    expect(resume).toHaveBeenCalledWith('account', {
      interactive: false,
      signal: controller.signal
    })
    expect(developer).toHaveBeenCalledWith(session, {
      signal: controller.signal
    })
  })
})
