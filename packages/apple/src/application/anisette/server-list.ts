// The remote community list of anisette servers (SideStore's), which the anisette service tries after the servers
// the user added and before its own built-in backup. The remote list is kept up to date: fetched again once it is older than its maximum age
// (on the next anisette request, never polled), and the last list fetched is kept in the secret store, so a failed
// fetch or an offline start uses it instead of the built-in servers alone.

import { z } from 'zod'

import type {
  FetchedList,
  RemoteServerList
} from '@apple/application/anisette/types.ts'
import type { AnisetteServer } from '@apple/domain/types.ts'
import { fetchApple } from '@apple/infrastructure/http.ts'
import type { AppleDeps } from '@apple/types.ts'
import {
  compact,
  isAbortError,
  isPublicHttpsUrl,
  utf8Decode,
  utf8Encode
} from '@signet/kernel'

const serverListSchema = z.looseObject({
  servers: z.array(z.looseObject({ name: z.string().min(1), address: z.url() }))
})

/** The address without trailing slashes; a loop, not a regex, so a hostile address can't make it backtrack. */
const withoutTrailingSlashes = (address: string): string => {
  let end = address.length
  while (end > 0 && address[end - 1] === '/') end -= 1

  return address.slice(0, end)
}

const serverKey = (server: AnisetteServer): string =>
  withoutTrailingSlashes(server.address).toLowerCase()

/** Keeps the first of servers with the same address (ignoring case and trailing slashes). */
export const dedupe = (
  servers: readonly AnisetteServer[]
): AnisetteServer[] => {
  const seen = new Set<string>()

  return servers.filter((server) => {
    const key = serverKey(server)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** A remote-list server as a canonical public HTTPS base URL; undefined for a local or identity-carrying endpoint. */
const safeRemoteAddress = (address: string): string | undefined => {
  try {
    const url = new URL(address)
    if (!(isPublicHttpsUrl(address) && !url.search && !url.hash))
      return undefined

    return withoutTrailingSlashes(url.toString())
  } catch {
    return undefined
  }
}

const protocolOf = (address: string): string | undefined => {
  try {
    return new URL(address).protocol
  } catch {
    return undefined
  }
}

/**
 * The remote list is untrusted input: an anisette server sees this machine's identity and relays its
 * provisioning, so only safe public HTTPS servers are accepted from it. Plain HTTP, local addresses and
 * non-default ports are allowed only for a server the user configured explicitly (e.g. a local sidecar).
 */
const safeRemoteServers = (
  deps: AppleDeps,
  servers: readonly AnisetteServer[]
): { servers: AnisetteServer[]; skipped: string[] } => {
  const secure: AnisetteServer[] = []
  const insecure: string[] = []
  const unsafe: string[] = []
  for (const server of servers) {
    const address = safeRemoteAddress(server.address)
    if (protocolOf(server.address) !== 'https:') {
      insecure.push(server.name)
    } else if (address === undefined) {
      unsafe.push(server.name)
    } else {
      secure.push({ ...server, address })
    }
  }
  if (insecure.length > 0)
    deps.logger.warn(
      'ignoring non-HTTPS anisette servers from the remote list',
      { servers: insecure }
    )
  if (unsafe.length > 0)
    deps.logger.warn('ignoring unsafe anisette servers from the remote list', {
      servers: unsafe
    })

  return { servers: secure, skipped: insecure }
}

/** The remote list's safe public HTTPS servers and the plain-HTTP names left out, or undefined when it cannot be fetched. */
const fetchRemoteServers = async (
  deps: AppleDeps,
  signal?: AbortSignal
): Promise<{ servers: AnisetteServer[]; skipped: string[] } | undefined> => {
  const { config } = deps
  try {
    const response = await fetchApple(deps, config.anisetteServerListUrl, {
      timeoutMs: config.timeouts.healthCheckMs,
      ...compact({ signal })
    })

    return safeRemoteServers(
      deps,
      serverListSchema.parse(JSON.parse(utf8Decode(response.body))).servers
    )
  } catch (error) {
    if (signal?.aborted && isAbortError(error)) throw error
    deps.logger.warn(
      'anisette server list unavailable; using the last known list',
      { cause: error }
    )
    return undefined
  }
}

const STORED_LIST_KEY = 'anisette/server-list'

const storedListSchema = z.object({
  fetchedAt: z.number(),
  skipped: z.array(z.string()).optional(),
  servers: z.array(
    z.object({
      name: z.string(),
      address: z.string(),
      protocol: z.enum(['v1', 'v3']).optional()
    })
  )
})

const loadStoredList = async (
  deps: AppleDeps
): Promise<FetchedList | undefined> => {
  try {
    const raw = await deps.secrets.get(STORED_LIST_KEY)
    if (!raw) return undefined
    const parsed = storedListSchema.safeParse(JSON.parse(utf8Decode(raw)))

    if (!parsed.success) return undefined

    const filtered = safeRemoteServers(
      deps,
      parsed.data.servers.map((server) => compact(server))
    )

    return {
      fetchedAt: parsed.data.fetchedAt,
      servers: filtered.servers,
      skipped: parsed.data.skipped ?? []
    }
  } catch (error) {
    deps.logger.warn('saved anisette server list unreadable', { cause: error })
    return undefined
  }
}

export const createRemoteServerList = (deps: AppleDeps): RemoteServerList => {
  const { clock } = deps
  let known: FetchedList | undefined
  let loaded = false
  let failedAt: number | undefined
  let inFlight: Promise<AnisetteServer[]> | undefined

  const isFresh = (now: number): boolean =>
    known !== undefined &&
    now - known.fetchedAt < deps.config.anisetteServerListMaxAgeMs

  const isRetryDue = (now: number): boolean =>
    failedAt === undefined ||
    now - failedAt >= deps.config.anisetteServerListRetryMs

  const loadOnce = async () => {
    if (loaded) return
    known = await loadStoredList(deps)
    loaded = true
  }

  const refresh = async (
    force: boolean,
    signal?: AbortSignal
  ): Promise<AnisetteServer[]> => {
    signal?.throwIfAborted()
    await loadOnce()
    const now = clock.now().getTime()
    if (!force && (isFresh(now) || !isRetryDue(now)))
      return known?.servers ?? []
    const fetched = await fetchRemoteServers(deps, signal)
    if (!fetched) {
      failedAt = now
      return known?.servers ?? []
    }
    failedAt = undefined
    known = { ...fetched, fetchedAt: now }
    await deps.secrets.set(STORED_LIST_KEY, utf8Encode(JSON.stringify(known)))
    deps.logger.debug('anisette server list updated', {
      servers: fetched.servers.length
    })
    signal?.throwIfAborted()

    return fetched.servers
  }

  const run = (
    force: boolean,
    signal?: AbortSignal
  ): Promise<AnisetteServer[]> => {
    // A caller-scoped cancellation cannot cancel a fetch shared with every other caller; fetch separately instead.
    if (signal) return refresh(force, signal)
    // A forced update waits for a fetch already going, then fetches itself.
    const previous = inFlight ?? Promise.resolve([])
    const next = force
      ? previous.then(
          () => refresh(true),
          () => refresh(true)
        )
      : (inFlight ?? refresh(false))
    const tracked = next.finally(() => {
      if (inFlight === tracked) inFlight = undefined
    })
    inFlight = tracked

    return tracked
  }

  return {
    current: (signal) => run(false, signal),
    snapshot: async () => {
      await loadOnce()
      return known
    },
    update: async () => {
      await run(true)
      return known
    }
  }
}
