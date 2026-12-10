import { describe, expect, it } from 'vitest'

import { startScriptedRun } from '@ui/services/engine/fake/scripted-run.ts'

describe('startScriptedRun cancellation', () => {
  it('starts cancelled when the caller already aborted', async () => {
    const caller = new AbortController()
    caller.abort()

    const run = startScriptedRun({
      pipelineId: 'test',
      steps: [
        {
          stepId: 'work',
          labelKey: 'step.prepare',
          run: async () => ({ done: true })
        }
      ],
      initial: {},
      options: { signal: caller.signal },
      delayMs: 0
    })

    await expect(run.result).resolves.toMatchObject({ status: 'cancelled' })
  })
})
