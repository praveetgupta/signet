// Requests waiting for their response: each settles once, on its response, its timeout, or the channel closing.

import type { RequestTable, Waiting } from '@rpc/application/client/types.ts'
import { disconnected, timedOut } from '@rpc/domain/errors.ts'
import type { Transport } from '@rpc/domain/ports/transport.ts'
import { PROTOCOL_VERSION } from '@rpc/domain/protocol/common.ts'
import type { RequestBody } from '@rpc/domain/protocol/types.ts'
import { type SignetError, toSignetError } from '@signet/kernel'

export const createRequestTable = (
  transport: Transport,
  timeoutMs: number
): RequestTable => {
  const waiting = new Map<string, Waiting>()
  let closed = false

  const settle = (id: string): Waiting | undefined => {
    const entry = waiting.get(id)
    if (!entry) return undefined
    waiting.delete(id)
    clearTimeout(entry.timer)
    return entry
  }

  const reject = (id: string, error: SignetError): void =>
    settle(id)?.reject(error)

  const post = (id: string, body: RequestBody): void => {
    try {
      transport.send({ v: PROTOCOL_VERSION, id, ...body })
    } catch (error) {
      reject(id, toSignetError(error, disconnected().code))
    }
  }

  const abortReason = (signal: AbortSignal): unknown =>
    signal.reason ??
    new DOMException('The operation was aborted.', 'AbortError')

  const sendWithSignal = (
    body: RequestBody,
    signal?: AbortSignal
  ): Promise<unknown> => {
    if (closed) return Promise.reject(disconnected())
    if (signal?.aborted) return Promise.reject(abortReason(signal))
    const id = crypto.randomUUID()
    const response = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(
        () => settle(id)?.reject(timedOut(timeoutMs)),
        timeoutMs
      )
      waiting.set(id, { resolve, reject, timer })
    })

    const cancel = () => {
      const entry = settle(id)
      if (!entry || !signal) return
      entry.reject(abortReason(signal))
      // The server ignores an unknown or already-answered query id; this request is only to stop its work.
      void sendWithSignal({ type: 'cancel-query', queryId: id }).catch(() => {})
    }
    signal?.addEventListener('abort', cancel, { once: true })
    post(id, body)
    if (!signal) return response

    return response.finally(() => signal.removeEventListener('abort', cancel))
  }

  return {
    send: sendWithSignal,
    resolve: (id, value) => settle(id)?.resolve(value),
    reject,
    close: () => {
      closed = true
      for (const id of [...waiting.keys()]) reject(id, disconnected())
    }
  }
}
