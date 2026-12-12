// Automatic refresh across a renderer restart: a retry already backing off must not start again at once.
import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ErrorCode, SignetError } from '@signet/kernel'
import { StepLabel } from '@signet/rpc'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { FAKE_IPHONE } from '@ui/services/engine/fake/fake-data.ts'
import { createFakeEngine } from '@ui/services/engine/fake/fake-engine.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import { startScriptedRun } from '@ui/services/engine/fake/scripted-run.ts'
import { AutoRefreshKey } from '@ui/state/auto-refresh/constants.ts'

vi.mock('@ui/state/auto-refresh/constants.ts', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@ui/state/auto-refresh/constants.ts')>()

  return {
    ...actual,
    AUTO_REFRESH_RETRY_DELAYS_MS: [10_000, 20_000]
  }
})

const failingRefreshRun = () =>
  startScriptedRun({
    pipelineId: 'refreshApps',
    steps: [
      {
        stepId: 'install-0',
        labelKey: StepLabel.install,
        run: async () => {
          throw new SignetError(ErrorCode.Offline)
        }
      }
    ],
    initial: {},
    delayMs: 0
  })

describe('automatic-refresh retry persistence', () => {
  it('does not restart a backoff immediately after the renderer reloads', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi
      .spyOn(backing, 'refreshApps')
      .mockImplementation(
        () =>
          failingRefreshRun() as unknown as ReturnType<
            typeof backing.refreshApps
          >
      )
    const client = () =>
      createFakeEngineClient({
        delayMs: 0,
        appleDelayMs: 0,
        overrides: backing
      })

    const first = await renderApp('/apps', { engine: client() })
    await waitFor(() => expect(refreshRuns).toHaveBeenCalledOnce(), {
      timeout: 3000
    })
    const firstRun = refreshRuns.mock.results[0]
    if (firstRun?.type !== 'return') throw new Error('first try missing')
    await firstRun.value.result
    const saved = first.services.preferences.read(AutoRefreshKey.attempts)
    expect(saved).toBeTruthy()
    expect(saved).not.toContain('studio@example.com')
    expect(saved).not.toContain(FAKE_IPHONE)
    expect(saved).not.toContain('app.signet.demo.cometplayer')
    first.unmount()

    await renderApp('/apps', {
      engine: client(),
      preferences: { [AutoRefreshKey.attempts]: saved ?? '' }
    })
    // The first backoff is ten seconds in this test. Without persistence the fresh renderer starts its own first
    // try as soon as Apps loads, long before this.
    await new Promise((resolve) => setTimeout(resolve, 150))

    expect(refreshRuns).toHaveBeenCalledOnce()
  })
})
