// Attention notifications are main-process only: renderer text is treated as untrusted, shortened, control-free and
// rate-limited, and a click always does the one fixed action of revealing Signet.
import type { IpcMain } from 'electron'

import type {
  AttentionNotificationServiceDeps,
  CleanAttentionInput,
  DesktopNotification
} from '@desktop/main/notifications/types.ts'
import { ATTENTION_NOTIFICATION_CHANNEL } from '@desktop/shared/notifications.ts'

const TITLE_MAX = 80
const BODY_MAX = 180
const SAME_KIND_QUIET_MS = 60_000
const ANY_KIND_QUIET_MS = 10_000
const HOUR_MS = 60 * 60 * 1000
const MAX_PER_HOUR = 4
const SHOW_CONFIRM_MS = 1_500
const MAX_ACTIVE_NOTIFICATIONS = 16

const CONTROL_CHARACTER = /\p{Cc}/u
const FORMAT_CHARACTER = /\p{Cf}/u
// Zero-width joiners are meaningful letters in some translations, unlike bidi and other invisible format controls.
const KEEP_FORMAT_CHARACTERS = new Set(['\u200c', '\u200d'])

const firstCodePoints = (value: string, maxLength: number): string => {
  let taken = ''
  let count = 0
  for (const character of value) {
    if (count === maxLength) break
    taken += character
    count += 1
  }

  return taken
}

const withoutUnsafeControls = (value: string): string =>
  [...value]
    .map((character) =>
      CONTROL_CHARACTER.test(character) ||
      (FORMAT_CHARACTER.test(character) &&
        !KEEP_FORMAT_CHARACTERS.has(character))
        ? ' '
        : character
    )
    .join('')

const clean = (value: unknown, maxLength: number): string | undefined => {
  if (typeof value !== 'string') return undefined
  // Cut before normalizing so an overlong renderer string can never become expensive main-process work.
  const text = withoutUnsafeControls(firstCodePoints(value, maxLength))
    .replace(/\s+/g, ' ')
    .trim()

  return text === '' ? undefined : text
}

const kindOf = (value: unknown): CleanAttentionInput['kind'] | undefined =>
  value === 'automatic-refresh-question' || value === 'automatic-refresh-failed'
    ? value
    : undefined

const readInput = (input: unknown): CleanAttentionInput | undefined => {
  if (typeof input !== 'object' || input === null) return undefined
  const fields = input as Record<string, unknown>
  const kind = kindOf(fields.kind)
  const title = clean(fields.title, TITLE_MAX)
  const body = clean(fields.body, BODY_MAX)
  if (kind === undefined || title === undefined || body === undefined)
    return undefined

  return { kind, title, body }
}

const waitForShow = (
  notification: DesktopNotification,
  timeoutMs: number
): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    let answered = false
    const answer = (value: boolean) => {
      if (answered) return
      answered = true
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => answer(false), timeoutMs)
    notification.once('show', () => answer(true))
    notification.once('failed', () => answer(false))
    notification.show()
  })

const closeQuietly = (notification: DesktopNotification): void => {
  try {
    notification.close()
  } catch {
    // It never became visible; closing is only best-effort cleanup.
  }
}

/** Serves attention notifications as one fixed-shape IPC. A duplicate counts as shown; a different flood does not. */
export const serveAttentionNotifications = (
  ipc: Pick<IpcMain, 'handle'>,
  deps: AttentionNotificationServiceDeps
): void => {
  const now = deps.now ?? (() => Date.now())
  if (deps.handleActivation)
    try {
      // Windows can activate a toast after its first close event, or even relaunch Signet from Action Center.
      deps.handleActivation(deps.reveal)
    } catch (error) {
      deps.logger.warn('could not register notification activation', { error })
    }
  const active = new Set<DesktopNotification>()
  const attemptedAt: number[] = []
  let last:
    | { readonly kind: string; readonly at: number; shown: boolean }
    | undefined
  let queue = Promise.resolve()

  const handle = async (input: unknown): Promise<boolean> => {
    if (!deps.isSupported()) return false
    const attention = readInput(input)
    if (attention === undefined) return false
    const { kind, title, body } = attention

    const at = now()
    while (attemptedAt[0] !== undefined && at - attemptedAt[0] >= HOUR_MS)
      attemptedAt.shift()
    if (last) {
      if (last.kind === kind && at - last.at < SAME_KIND_QUIET_MS)
        return last.shown
      if (at - last.at < ANY_KIND_QUIET_MS) return false
    }
    if (attemptedAt.length >= MAX_PER_HOUR) return false
    // Count the attempt before waiting for native confirmation: concurrent or failing hosts cannot bypass the budget.
    const attempt = { kind, at, shown: false }
    last = attempt
    attemptedAt.push(at)

    try {
      const notification = deps.create({ title, body })
      // Keep the native object alive until it is done; without a JS owner Electron can collect it before a click.
      const release = () => active.delete(notification)
      active.add(notification)
      const oldest = active.values().next().value
      if (active.size > MAX_ACTIVE_NOTIFICATIONS && oldest) {
        active.delete(oldest)
        // Never leave a delivered notification behind whose click no longer has a live handler.
        closeQuietly(oldest)
      }
      notification.once('click', () => {
        release()
        deps.reveal()
      })
      notification.once('close', release)

      const shown = await waitForShow(
        notification,
        deps.showTimeoutMs ?? SHOW_CONFIRM_MS
      )

      if (!shown) {
        release()
        closeQuietly(notification)
        deps.logger.info('attention notification was not confirmed', { kind })
        return false
      }

      notification.once('failed', release)
      attempt.shown = true
      return true
    } catch (error) {
      deps.logger.warn('could not show an attention notification', { error })
      return false
    }
  }

  ipc.handle(ATTENTION_NOTIFICATION_CHANNEL, (_event, input: unknown) => {
    // Native confirmation is asynchronous, so serialize requests; parallel IPC must not pass the rate checks together.
    const answer = queue.then(() => handle(input))
    queue = answer.then(
      () => undefined,
      () => undefined
    )
    return answer
  })
}
