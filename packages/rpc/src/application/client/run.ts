// The UI's handle on a run in the Engine: events replayed to late subscribers, the waiting prompt, and the result.
// Answers, declines and cancels go to the server; the server's events and outcome come back through `deliver`.

import type { ClientRun, ClientRunDeps } from '@rpc/application/client/types.ts'
import { createEventLog } from '@rpc/application/event-log.ts'
import { noPrompt } from '@rpc/domain/errors.ts'
import type {
  RequestBody,
  WireRunEvent,
  WireRunResult
} from '@rpc/domain/protocol/types.ts'
import type { RemoteResult } from '@rpc/domain/types.ts'
import type { PromptRequest, RunEvent } from '@signet/installer'
import { compact, SignetError, toSignetError } from '@signet/kernel'

const toRunEvent = (event: WireRunEvent): RunEvent => {
  if (event.type === 'step-failed')
    return { ...event, error: SignetError.fromJSON(event.error) }
  if (event.type === 'prompt')
    return { type: event.type, request: compact(event.request) }
  return compact(event) as RunEvent
}

const toResult = <S>(result: WireRunResult): RemoteResult<S> => {
  // The state is the Engine's run state without its file handles: `S` is `Wire<…>` of that state.
  if (result.status === 'completed')
    return { status: result.status, state: result.state as S }
  if (result.status === 'cancelled') return result
  return { ...result, error: SignetError.fromJSON(result.error) }
}

export const createClientRun = <S>({
  runId,
  request,
  logger
}: ClientRunDeps): ClientRun<S> => {
  const events = createEventLog<RunEvent>()
  let pending: PromptRequest | undefined
  let ended = false
  let settle: {
    resolve: (result: RemoteResult<S>) => void
    reject: (error: SignetError) => void
  }
  const result = new Promise<RemoteResult<S>>((resolve, reject) => {
    settle = { resolve, reject }
  })
  // A UI that never looks at the result must not see an unhandled rejection when the channel closes.
  result.catch(() => {})

  /** The server is authoritative: if the run ended meanwhile, its outcome arrives anyway. */
  const tell = (body: RequestBody): void => {
    request(body).catch((error: unknown) =>
      logger.debug('RPC run request failed', {
        runId,
        type: body.type,
        code: toSignetError(error).code
      })
    )
  }

  const takePrompt = (): void => {
    if (!pending) throw noPrompt()
    pending = undefined
  }

  const end = (): void => {
    ended = true
    pending = undefined
  }

  // The server creates its handle while answering `start`; cancellation sent before that answer can
  // interrupt input preparation or arrive before the run exists. Hold it until the answer.
  let startAcknowledged = false
  let cancelRequested = false
  const cancel = (): void => {
    if (!ended) tell({ type: 'cancel', runId })
  }

  return {
    acknowledgeStart: () => {
      startAcknowledged = true
      if (cancelRequested) cancel()
    },
    handle: {
      subscribe: events.subscribe,
      pending: () => pending,
      answer: (answer) => {
        takePrompt()
        tell({ type: 'answer', runId, answer })
      },
      decline: () => {
        takePrompt()
        tell({ type: 'decline', runId })
      },
      cancel: () => {
        if (startAcknowledged) cancel()
        else if (!ended) cancelRequested = true
      },
      result
    },
    event: (wire) => {
      const event = toRunEvent(wire)
      if (event.type === 'prompt') pending = event.request
      events.emit(event)
    },
    finish: (wire) => {
      end()
      settle.resolve(toResult<S>(wire))
    },
    fail: (error) => {
      end()
      settle.reject(error)
    }
  }
}
