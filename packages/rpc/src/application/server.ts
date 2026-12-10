// The Engine's side of the channel: validates every request, answers queries, starts and tracks runs, and sends
// every failure back as a serialized SignetError. Nothing a peer sends can make it throw.

import type { z } from 'zod'

import { createCheckpointStore } from '@rpc/application/server/checkpoints.ts'
import { createCommandStarter } from '@rpc/application/server/commands.ts'
import { createLogRequests } from '@rpc/application/server/logs.ts'
import { createQueryRunner } from '@rpc/application/server/queries.ts'
import { createRunRegistry } from '@rpc/application/server/runs.ts'
import { createSaveFolders } from '@rpc/application/server/save-folders.ts'
import { createSubscriptionRegistry } from '@rpc/application/server/subscriptions.ts'
import type {
  RequestHandlers,
  RpcServer,
  RpcServerOptions
} from '@rpc/application/types.ts'
import { invalidMessage } from '@rpc/domain/errors.ts'
import { PROTOCOL_VERSION, referencedId } from '@rpc/domain/protocol/common.ts'
import { requestSchema } from '@rpc/domain/protocol/requests.ts'
import type {
  MessageBody,
  QueryDownloadProgress,
  Request
} from '@rpc/domain/protocol/types.ts'
import { toWire } from '@rpc/domain/wire.ts'
import {
  ErrorCode,
  type LogRecord,
  type SignetError,
  silentLogger,
  toSignetError
} from '@signet/kernel'

const PROGRESS_INTERVAL_MS = 100

/**
 * Query progress is useful at a glance, not one message per chunk: the first byte count goes at once, then at most
 * ten a second, with the download's last count always immediate. Timers stop with the query.
 */
const createProgressForwarder = (
  progressId: string | undefined,
  send: (body: MessageBody) => void
): {
  readonly onProgress?: (progress: QueryDownloadProgress) => void
  readonly stop: () => void
} => {
  if (!progressId) return { stop: () => {} }
  let lastSentAt = 0
  let latest: QueryDownloadProgress | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const post = (progress: QueryDownloadProgress): void => {
    lastSentAt = Date.now()
    send({ type: 'query-progress', progressId, progress })
  }
  const flush = (): void => {
    timer = undefined
    const progress = latest
    latest = undefined
    if (progress) post(progress)
  }
  const clear = (): void => {
    if (timer) clearTimeout(timer)
    timer = undefined
    latest = undefined
  }

  return {
    onProgress: (progress) => {
      const complete =
        progress.total !== undefined && progress.received >= progress.total
      const elapsed = Date.now() - lastSentAt
      if (complete || elapsed >= PROGRESS_INTERVAL_MS) {
        clear()
        post(progress)
        return
      }
      latest = progress
      if (!timer) timer = setTimeout(flush, PROGRESS_INTERVAL_MS - elapsed)
    },
    stop: clear
  }
}

export const createRpcServer = ({
  engine,
  transport,
  resolveIpa,
  logs,
  chooseIpas,
  chooseSaveFolder,
  downloadCache,
  logger = silentLogger
}: RpcServerOptions): RpcServer => {
  const log = logger.child({ scope: 'rpc' })
  const lifetime = new AbortController()
  const checkpoints = createCheckpointStore()

  /** `quiet` sends never log a failure: a log entry that fails to send must not log another entry to send. */
  const send = (body: MessageBody, { quiet = false } = {}): void => {
    if (lifetime.signal.aborted) return
    try {
      transport.send({ v: PROTOCOL_VERSION, ...body })
    } catch (error) {
      if (quiet) return
      log.warn('RPC send failed', {
        type: body.type,
        code: toSignetError(error).code
      })
    }
  }

  const runQuery = createQueryRunner(engine, resolveIpa)
  const saveFolders = createSaveFolders(chooseSaveFolder)
  const runs = createRunRegistry({
    startCommand: createCommandStarter(engine, resolveIpa, saveFolders),
    checkpoints,
    send
  })

  const subscriptions = createSubscriptionRegistry(
    engine,
    logs,
    (subscriptionId, event, options) =>
      send({ type: 'subscription-event', subscriptionId, event }, options)
  )
  const logRequests = createLogRequests(logs)
  const activeQueries = new Map<string, AbortController>()

  const answerQuery = (request: Extract<Request, { type: 'query' }>) => {
    const controller = new AbortController()
    const progress = createProgressForwarder(request.progressId, send)
    const stop = () => controller.abort()
    activeQueries.set(request.id, controller)
    if (lifetime.signal.aborted) controller.abort()
    else lifetime.signal.addEventListener('abort', stop, { once: true })

    return Promise.resolve()
      .then(() =>
        runQuery(
          request.call,
          controller.signal,
          progress.onProgress ? { onProgress: progress.onProgress } : undefined
        )
      )
      .finally(() => {
        progress.stop()
        lifetime.signal.removeEventListener('abort', stop)
        activeQueries.delete(request.id)
      })
  }

  const handlers: RequestHandlers = {
    query: answerQuery,
    'cancel-query': (request) => {
      activeQueries.get(request.queryId)?.abort()
      return null
    },
    start: (request) => runs.start(request),
    answer: (request) => runs.answer(request.runId, request.answer),
    decline: (request) => runs.decline(request.runId),
    cancel: (request) => runs.cancel(request.runId),
    subscribe: (request) =>
      subscriptions.subscribe(request.subscriptionId, request.topic),
    unsubscribe: (request) => subscriptions.unsubscribe(request.subscriptionId),
    logs: (request) => logRequests.page(request.query),
    'log-level': (request) => logRequests.level(request.level),
    log: (request) => logRequests.write(request.record as LogRecord),
    'choose-ipas': () => chooseIpas?.() ?? [],
    'choose-save-folder': () => saveFolders.choose(),
    'download-cache': () => downloadCache?.stats() ?? null,
    'clear-download-cache': () => downloadCache?.clear() ?? null
  }

  const sendError = (id: string, error: SignetError): void => {
    // A catalogued failure is an answer the UI shows; an unexpected one is a bug worth seeing in the log.
    if (error.code === ErrorCode.Unexpected)
      log.warn('RPC request failed unexpectedly', {
        id,
        message: error.message,
        cause: error.cause
      })
    else log.debug('RPC request failed', { id, code: error.code })
    send({ type: 'error', id, error: error.toJSON() })
  }

  const respond = async (request: Request): Promise<void> => {
    try {
      const value = await (
        handlers[request.type] as (request: Request) => unknown
      )(request)
      send({ type: 'response', id: request.id, value: toWire(value) })
    } catch (error) {
      sendError(request.id, toSignetError(error))
    }
  }

  const rejectInvalid = (message: unknown, issues: z.ZodError): void => {
    const error = invalidMessage(issues)
    log.warn('invalid RPC request', { issues: error.data?.issues })
    const id = referencedId(message)
    if (id !== undefined) sendError(id, error)
  }

  const onMessage = (message: unknown): void => {
    const parsed = requestSchema.safeParse(message)
    if (!parsed.success) {
      rejectInvalid(message, parsed.error)
      return
    }
    void respond(parsed.data)
  }

  const unsubscribe = transport.onMessage(onMessage)

  const shutdown = (): void => {
    if (lifetime.signal.aborted) return
    lifetime.abort()
    for (const controller of activeQueries.values()) controller.abort()
    activeQueries.clear()
    unsubscribe()
    stopWatchingClose()
    runs.cancelAll()
    subscriptions.closeAll()
    checkpoints.clear()
  }

  const stopWatchingClose = transport.onClose(shutdown)

  return {
    close: () => {
      shutdown()
      transport.close()
    }
  }
}
