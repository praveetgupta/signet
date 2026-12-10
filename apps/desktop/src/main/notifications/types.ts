import type { Logger } from '@signet/kernel'

/** The narrow part of an Electron notification the service uses, injected for tests. */
export type DesktopNotification = {
  once(event: 'click', listener: () => void): unknown
  once(event: 'close', listener: () => void): unknown
  once(event: 'failed', listener: () => void): unknown
  once(event: 'show', listener: () => void): unknown
  show(): void
  close(): void
}

export type CleanAttentionInput = {
  readonly kind: 'automatic-refresh-question' | 'automatic-refresh-failed'
  readonly title: string
  readonly body: string
}

export type AttentionNotificationServiceDeps = {
  readonly isSupported: () => boolean
  readonly create: (input: {
    readonly title: string
    readonly body: string
  }) => DesktopNotification
  readonly reveal: () => void
  /** Windows' process-wide toast activation hook; instance clicks still work elsewhere. */
  readonly handleActivation?: (listener: () => void) => void
  readonly logger: Logger
  /** Test hook; production uses Date.now. */
  readonly now?: () => number
  /** Test hook; production waits briefly for the native `show` event. */
  readonly showTimeoutMs?: number
}
