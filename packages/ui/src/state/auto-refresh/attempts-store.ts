import type { PreferencesStore } from '@ui/services/preferences/preferences-store.ts'
import {
  AUTO_REFRESH_MAX_ATTEMPTS,
  AutoRefreshKey
} from '@ui/state/auto-refresh/constants.ts'
import type { AutoRefreshAttempt } from '@ui/state/auto-refresh/types.ts'

const STORE_VERSION = 1
const MAX_STORED_ATTEMPTS = 128
const ATTEMPT_TTL_MS = 45 * 24 * 60 * 60 * 1000
const MAX_NEXT_AT_MS = 24 * 60 * 60 * 1000
const MAX_READ_ENTRIES = 4096
const MAX_UPDATED_AT_SKEW_MS = 5 * 60 * 1000

type StoredAttempt = AutoRefreshAttempt & {
  readonly updatedAt: number
}

const validKey = (key: unknown): key is string =>
  typeof key === 'string' && /^[0-9a-f]{64}$/.test(key)

const validUpdatedAt = (value: unknown, now: number): number | undefined =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= now + MAX_UPDATED_AT_SKEW_MS
    ? value
    : undefined

const readAttempt = (
  value: unknown,
  now: number
): StoredAttempt | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const candidate = value as {
    count?: unknown
    nextAt?: unknown
    updatedAt?: unknown
  }
  const updatedAt = validUpdatedAt(candidate.updatedAt, now)
  if (
    typeof candidate.count !== 'number' ||
    !Number.isInteger(candidate.count) ||
    candidate.count < 1 ||
    updatedAt === undefined ||
    now - updatedAt > ATTEMPT_TTL_MS
  )
    return undefined

  const count = Math.min(candidate.count, AUTO_REFRESH_MAX_ATTEMPTS)
  if (count >= AUTO_REFRESH_MAX_ATTEMPTS)
    return { count, nextAt: Number.POSITIVE_INFINITY, updatedAt }
  if (
    typeof candidate.nextAt !== 'number' ||
    !Number.isFinite(candidate.nextAt) ||
    candidate.nextAt < 0 ||
    candidate.nextAt > now + MAX_NEXT_AT_MS
  )
    return undefined

  return { count, nextAt: candidate.nextAt, updatedAt }
}

/** Raw attempts exactly as stored, with their write time for merging and bounded retention. */
const readStored = (
  preferences: PreferencesStore,
  now: number
): Map<string, StoredAttempt> => {
  const saved = preferences.read(AutoRefreshKey.attempts)
  if (!saved) return new Map()
  let parsed: unknown
  try {
    parsed = JSON.parse(saved)
  } catch {
    return new Map()
  }
  if (typeof parsed !== 'object' || parsed === null) return new Map()
  const root = parsed as {
    version?: unknown
    attempts?: unknown
  }
  if (
    root.version !== STORE_VERSION ||
    typeof root.attempts !== 'object' ||
    root.attempts === null
  )
    return new Map()

  const attempts = new Map<string, StoredAttempt>()
  for (const [key, value] of Object.entries(root.attempts).slice(
    0,
    MAX_READ_ENTRIES
  )) {
    if (!validKey(key)) continue
    const attempt = readAttempt(value, now)
    if (attempt) attempts.set(key, attempt)
  }

  return new Map(
    [...attempts]
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_STORED_ATTEMPTS)
  )
}

/**
 * Reads the bounded retry state left by the last launch. Corrupt or implausibly far-future input is dropped rather
 * than trusted: losing backoff can cause one extra refresh attempt, while trusting it could keep an app expired.
 */
export const readAutoRefreshAttempts = (
  preferences: PreferencesStore,
  now = Date.now()
): Map<string, AutoRefreshAttempt> =>
  new Map(
    [...readStored(preferences, now)].map(([key, attempt]) => [
      key,
      { count: attempt.count, nextAt: attempt.nextAt }
    ])
  )

/** The conservative answer when two windows raced: never lower the count or move the next try earlier. */
const strongerAttempt = (
  memory: AutoRefreshAttempt,
  stored: StoredAttempt
): AutoRefreshAttempt => {
  if (memory.count !== stored.count)
    return memory.count > stored.count ? memory : stored

  return memory.nextAt >= stored.nextAt ? memory : stored
}

/**
 * Persists the bounded retry state. The write is merged rather than replacement-only so another window's keys—and
 * any stronger backoff it recorded—are not erased. Unknown old keys age out and the whole state is capped.
 */
export const writeAutoRefreshAttempts = (
  preferences: PreferencesStore,
  attempts: ReadonlyMap<string, AutoRefreshAttempt>,
  now = Date.now()
): void => {
  const stored = readStored(preferences, now)
  const merged = new Map<string, StoredAttempt>(stored)

  for (const [key, attempt] of attempts) {
    if (!validKey(key)) continue
    const existing = stored.get(key)
    if (!existing) {
      merged.set(key, { ...attempt, updatedAt: now })
      continue
    }
    const stronger = strongerAttempt(attempt, existing)
    const unchanged =
      stronger.count === existing.count && stronger.nextAt === existing.nextAt
    merged.set(key, {
      count: stronger.count,
      nextAt: stronger.nextAt,
      updatedAt: unchanged ? existing.updatedAt : now
    })
  }

  const kept = [...merged]
    .filter(([, attempt]) => now - attempt.updatedAt <= ATTEMPT_TTL_MS)
    .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_STORED_ATTEMPTS)
  const serialized = Object.fromEntries(
    kept.map(([key, attempt]) => [
      key,
      {
        count: attempt.count,
        nextAt: Number.isFinite(attempt.nextAt) ? attempt.nextAt : null,
        updatedAt: attempt.updatedAt
      }
    ])
  )

  preferences.write(
    AutoRefreshKey.attempts,
    JSON.stringify({ version: STORE_VERSION, attempts: serialized })
  )
}
