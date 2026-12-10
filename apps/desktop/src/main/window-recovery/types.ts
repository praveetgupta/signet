import type { RenderProcessGoneDetails } from 'electron'

import type { Logger } from '@signet/kernel'

/** A renderer process ending, or one that stayed unresponsive long enough to be treated as stopped. */
export type RendererRecoveryDetails = Omit<
  RenderProcessGoneDetails,
  'reason'
> & {
  readonly reason: RenderProcessGoneDetails['reason'] | 'unresponsive'
}

/** How often the current renderer has already been recovered inside the recovery time window. */
export type RendererRecoverySnapshot = {
  readonly attempts: number
  readonly since: number
}

export type RendererRecoveryRequest = {
  readonly reason: RendererRecoveryDetails['reason']
  readonly isQuitting: boolean
  readonly now: number
  readonly state: RendererRecoverySnapshot
}

/** What to do after one renderer process disappears. */
export type RendererRecoveryDecision = {
  readonly action: 'reload' | 'stop' | 'ignore'
  readonly state: RendererRecoverySnapshot
}

/** The small part of a BrowserWindow recovery may use. */
export type RendererRecoveryWindow = {
  isDestroyed(): boolean
  destroy(): void
  readonly webContents: {
    isDestroyed(): boolean
    forcefullyCrashRenderer(): void
    reload(): void
  }
}

export type RendererRecoveryHandlerDeps = {
  readonly logger: Logger
  readonly isQuitting: () => boolean
  readonly now?: () => number
}

export type UnresponsiveRendererRecoveryDeps = {
  readonly logger: Logger
  readonly isQuitting: () => boolean
  readonly recover: (
    window: RendererRecoveryWindow,
    details: RendererRecoveryDetails
  ) => void
}
