import type { BrowserWindow, RenderProcessGoneDetails } from 'electron'

import type { AppleConfigOverrides } from '@signet/apple'
import type { Engine } from '@signet/installer'

/** The small part of a desktop window needed to bring it back to the user. */
export type RevealableWindow = Pick<
  BrowserWindow,
  'focus' | 'isMinimized' | 'restore' | 'show'
>

export type WindowRevealDeps = {
  readonly openWindow: () => void
  readonly allWindows: () => readonly RevealableWindow[]
}

export type RendererGoneHandler = (
  window: BrowserWindow,
  details: RenderProcessGoneDetails
) => void

export type RendererUnresponsiveHandler = (window: BrowserWindow) => void

export type DesktopEngine = Engine & {
  /** Applies a newer verified signed configuration without restarting or losing in-memory sessions. */
  readonly updateAppleConfig: (overrides: AppleConfigOverrides) => void
}
