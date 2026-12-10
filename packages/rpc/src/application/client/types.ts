import type {
  RequestBody,
  WireRunEvent,
  WireRunResult
} from '@rpc/domain/protocol/types.ts'
import type { RemoteRunHandle } from '@rpc/domain/types.ts'
import type { Logger, SignetError } from '@signet/kernel'

export type Waiting = {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: unknown) => void
  readonly timer: ReturnType<typeof setTimeout>
}

export type RequestTable = {
  send(body: RequestBody, signal?: AbortSignal): Promise<unknown>
  resolve(id: string, value: unknown): void
  reject(id: string, error: SignetError): void
  /** Rejects everything waiting, and every later request, with `rpc.disconnected`. */
  close(): void
}

export type ClientRun<S> = {
  readonly handle: RemoteRunHandle<S>
  /** The server has created its run handle, so cancellation can be forwarded safely. */
  acknowledgeStart(): void
  event(event: WireRunEvent): void
  finish(result: WireRunResult): void
  fail(error: SignetError): void
}

export type ClientRunDeps = {
  readonly runId: string
  readonly request: (body: RequestBody) => Promise<unknown>
  readonly logger: Logger
}
