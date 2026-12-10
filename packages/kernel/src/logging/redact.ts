import { SENSITIVE_KEYS, SENSITIVE_WORDS } from '@kernel/logging/constants.ts'

export const REDACTED = '[redacted]'

/**
 * Field names whose values are always masked, matched case-insensitively.
 * Covers credentials, key material, Apple-account identifiers and addresses, anisette/device headers and device identifiers.
 */
export const DEFAULT_REDACT_PATTERN = new RegExp(
  `${SENSITIVE_WORDS.join('|')}|^(?:${SENSITIVE_KEYS.join('|')})$`,
  'i'
)

const MAX_DEPTH = 6
const URL_FIELD = /^(?:[a-z0-9]*url)$/i
/** Apple IDs are email addresses for most users; mask one even when it arrives under a generic key such as `id`. */
const EMAIL_PATTERN =
  /\b[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}\b/gi
/** The account-name segment of a macOS/Linux home path, leaving the useful rest of the path readable. */
const UNIX_HOME_PATTERN = /(\/(?:Users|home)\/)[^/\s\\'"),]+/g
/** The account-name segment of a Windows home path; spaces are allowed because Windows profile names can have them. */
const WINDOWS_HOME_PATTERN = /((?:\b[a-z]:)?\\Users\\)[^\\/'"),]+/gi

/** A URL carrying a query or fragment can carry a signed-download token; never put it in shareable logs. */
const urlValue = (value: unknown): unknown => {
  if (typeof value !== 'string' || !URL.canParse(value)) return value
  const url = new URL(value)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return value
  return url.search || url.hash ? REDACTED : value
}

const stringValue = (value: string): string =>
  value
    .replace(EMAIL_PATTERN, REDACTED)
    .replace(UNIX_HOME_PATTERN, `$1${REDACTED}`)
    .replace(WINDOWS_HOME_PATTERN, `$1${REDACTED}`)

const errorShape = (error: Error): Record<string, unknown> => {
  const shape: Record<string, unknown> = {
    name: error.name,
    message: error.message
  }
  if (error.cause !== undefined) shape.cause = error.cause
  return shape
}

/** An error's own `toJSON()` (SignetError has one), or its name, message and cause. */
const errorToJson = (error: Error): unknown =>
  'toJSON' in error && typeof error.toJSON === 'function'
    ? error.toJSON()
    : errorShape(error)

const fieldForLog = (
  key: string,
  item: unknown,
  pattern: RegExp,
  walkChild: (child: unknown) => unknown
): unknown => {
  if (pattern.test(key)) return REDACTED
  const clean = URL_FIELD.test(key) ? urlValue(item) : item

  return walkChild(clean)
}

const walk = (
  value: unknown,
  pattern: RegExp,
  depth: number,
  seen: WeakSet<object>
): unknown => {
  if (typeof value === 'function') return '[function]'
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'string') return stringValue(value)
    return typeof value === 'bigint' ? `${value}n` : value
  }
  if (value instanceof Uint8Array || value instanceof ArrayBuffer)
    return `<${value.byteLength} bytes>`
  if (value instanceof Date) return value.toISOString()
  if (seen.has(value)) return '[circular]'
  if (depth >= MAX_DEPTH) return '[truncated]'
  seen.add(value)

  const walkChild = (child: unknown): unknown =>
    walk(child, pattern, depth + 1, seen)
  if (value instanceof Error) return walkChild(errorToJson(value))
  if (Array.isArray(value)) return value.map((item) => walkChild(item))
  if (value instanceof Map) return walkChild(Object.fromEntries(value))

  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value))
    out[key] = fieldForLog(key, item, pattern, walkChild)
  return out
}

/**
 * Deep-copy `value` for logging: masks sensitive keys, summarises binary data, serialises
 * errors and breaks cycles. Never mutates the input.
 */
export const redact = (
  value: unknown,
  pattern: RegExp = DEFAULT_REDACT_PATTERN
): unknown => walk(value, pattern, 0, new WeakSet())
