import type { BrowserWindow, Menu, nativeImage, Tray } from 'electron'

import type { Logger } from '@signet/kernel'

/** The persisted close-to-background preference, kept in the main process because it owns the window's close behavior. */
export type BackgroundPreferenceStore = {
  isEnabled(): boolean
  setEnabled(enabled: boolean): void
}

/** Everything the tray/menu-bar controller needs, injected so its decisions are testable without a desktop session. */
export type BackgroundControllerDeps = {
  readonly preference: BackgroundPreferenceStore
  readonly platform: NodeJS.Platform
  readonly openWindow: () => void
  readonly allWindows: () => BrowserWindow[]
  readonly trayIconPath: string
  readonly templateIconPath: string
  readonly Tray: typeof Tray
  readonly Menu: typeof Menu
  readonly nativeImage: typeof nativeImage
  readonly logger: Logger
}

export type BackgroundController = {
  isEnabled(): boolean
  setEnabled(enabled: boolean): void
  /** Sets the tray menu's app-owned Open label. IPC input is untrusted, so this accepts and validates unknown data. */
  setOpenLabel(label: unknown): void
  shouldHideOnClose(): boolean
  destroy(): void
}
