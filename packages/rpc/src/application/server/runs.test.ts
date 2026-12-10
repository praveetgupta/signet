import { describe, expect, it, vi } from 'vitest'

import { createCheckpointStore } from '@rpc/application/server/checkpoints.ts'
import { createRunRegistry } from '@rpc/application/server/runs.ts'
import type { StartRequest } from '@rpc/application/server/types.ts'
import { PROTOCOL_VERSION } from '@rpc/domain/protocol/common.ts'
import type { PipelineResult, RunHandle } from '@signet/installer'

describe('createRunRegistry cancellation', () => {
  it('forwards cancellation that arrives while a command is starting', async () => {
    let inputsReady: () => void = () => {}
    const inputs = new Promise<void>((resolve) => {
      inputsReady = resolve
    })
    let started: () => void = () => {}
    const starting = new Promise<void>((resolve) => {
      started = resolve
    })
    const cancel = vi.fn()
    const handle: RunHandle<unknown> = {
      subscribe: () => () => {},
      pending: () => undefined,
      answer: () => {},
      decline: () => {},
      cancel,
      result: new Promise<PipelineResult<unknown>>(() => {})
    }
    const registry = createRunRegistry({
      startCommand: async () => {
        started()
        await inputs
        return handle
      },
      checkpoints: createCheckpointStore(),
      send: vi.fn()
    })
    const request: StartRequest = {
      v: PROTOCOL_VERSION,
      id: crypto.randomUUID(),
      type: 'start',
      runId: 'run-1',
      call: {
        command: 'signIn',
        input: { appleId: 'person@example.com' }
      }
    }

    const start = registry.start(request)
    await starting
    registry.cancel('run-1')
    inputsReady()
    await start

    expect(cancel).toHaveBeenCalledOnce()
  })
})
