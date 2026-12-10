import type { RenderProcessGoneDetails } from 'electron'

import type { Logger } from '@signet/kernel'

/** How often the current renderer has already been recovered inside the recovery time window. */
export type RendererRecoverySnapshot = {
  readonly attempts: number
  readonly since: number
}

export type RendererRecoveryRequest = {
  readonly reason: RenderProcessGoneDetails['reason']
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
    reload(): void
  }
}

export type RendererRecoveryHandlerDeps = {
  readonly logger: Logger
  readonly isQuitting: () => boolean
  readonly now?: () => number
}
