// WebSocketFactory over undici, with the same trust roots as the HTTP adapter. Public-looking hosts also use the
// public-IP DNS filter; explicit local anisette servers stay reachable.
import { Agent, WebSocket } from 'undici'

import {
  isPublicNetworkHost,
  publicLookup
} from '@desktop/main/adapters/http/public-ip.ts'
import { TRUSTED_ROOTS } from '@desktop/main/adapters/http/trusted-roots.ts'
import type { WebSocketFactory, WebSocketLike } from '@signet/apple'

const publicDispatcher = new Agent({
  connect: { ca: [...TRUSTED_ROOTS], lookup: publicLookup }
})
const localDispatcher = new Agent({
  connect: { ca: [...TRUSTED_ROOTS] }
})

export const createWebSocketFactory = (): WebSocketFactory => (url) => {
  const { hostname } = new URL(url)
  const dispatcher = isPublicNetworkHost(hostname)
    ? publicDispatcher
    : localDispatcher

  return new WebSocket(url, { dispatcher }) as unknown as WebSocketLike
}
