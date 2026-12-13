// Node HttpClient over node:https.
// - Trust: the standard Node roots, the OS's certificates and Apple Root CA (see http/trusted-roots.ts). Verification
//   stays on.
// - Every request uses a fresh connection (no agent pooling): Apple's GrandSlam front door rate-limits pooled
//   connections.
// - Redirects are followed only when safe (see http/redirects.ts); compressed bodies are decoded.

import { Readable } from 'node:stream'

import { decoded } from '@desktop/main/adapters/http/content-decoding.ts'
import {
  redirectTarget,
  shouldFollow
} from '@desktop/main/adapters/http/redirects.ts'
import { send, toHeaders } from '@desktop/main/adapters/http/send.ts'
import type { PublicOnlyMode } from '@desktop/main/adapters/types.ts'
import type { HttpClient, HttpRequest, HttpResponse } from '@signet/kernel'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

type Hop = {
  readonly url: URL
  readonly method: string
  readonly headers: Record<string, string>
  readonly body: HttpRequest['body']
}

const firstHop = (request: HttpRequest): Hop => ({
  url: new URL(request.url),
  method: request.method,
  headers: { ...request.headers },
  body: request.body
})

/** The next request after a redirect; 303 means "fetch the result with GET", so the body is dropped. */
const nextHop = (hop: Hop, status: number, location: string): Hop => {
  const { url, headers } = redirectTarget(hop.url, location, hop.headers)
  if (status === 303) return { url, headers, method: 'GET', body: undefined }
  return { ...hop, url, headers }
}

const DROPPED_RESPONSE_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ERR_STREAM_PREMATURE_CLOSE'
])

/** Cancellation and decompression/adapter bugs stay themselves; a network drop becomes `net.offline`. */
const responseFailure = (error: unknown, host: string): unknown => {
  if (
    error instanceof SignetError ||
    (error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError'))
  )
    return error
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : undefined

  return typeof code === 'string' && DROPPED_RESPONSE_CODES.has(code)
    ? new SignetError(ErrorCode.Offline, { cause: error, data: { host } })
    : error
}

/** A response body whose connection drops is the same offline failure as one that never answered. */
const offlineOnDrop = (
  body: ReadableStream<Uint8Array>,
  host: string,
  signal?: AbortSignal
): ReadableStream<Uint8Array> => {
  const reader = body.getReader()

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (error) {
        throw signal?.aborted
          ? (signal.reason ?? error)
          : responseFailure(error, host)
      }
    },
    cancel: (reason) => reader.cancel(reason)
  })
}

export const createNodeHttpClient = ({
  publicOnly = false
}: {
  publicOnly?: PublicOnlyMode
} = {}): HttpClient => ({
  request: async (request): Promise<HttpResponse> => {
    let hop = firstHop(request)
    for (let redirects = 0; ; redirects++) {
      const message = await send(hop.url, {
        method: hop.method,
        headers: hop.headers,
        ...compact({
          body: hop.body,
          publicOnly,
          signal: request.signal
        })
      })
      const status = message.statusCode ?? 0
      const location = message.headers.location
      if (shouldFollow(status, location, redirects)) {
        message.resume()
        hop = nextHop(hop, status, location)
        continue
      }
      const headers = toHeaders(message)

      return {
        status,
        headers,
        body: offlineOnDrop(
          Readable.toWeb(
            decoded(message, headers)
          ) as ReadableStream<Uint8Array>,
          hop.url.host,
          request.signal
        )
      }
    }
  }
})
