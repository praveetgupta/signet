// The narrow background-mode bridge: whether closing the window keeps Signet running behind the tray/menu-bar icon.

export const BACKGROUND_MODE_GLOBAL = 'signetBackgroundMode'
export const BACKGROUND_MODE_GET_CHANNEL = 'signet:background-mode:get'
export const BACKGROUND_MODE_SET_CHANNEL = 'signet:background-mode:set'

export type BackgroundModeBridge = {
  isEnabled(): Promise<boolean>
  setEnabled(enabled: boolean): Promise<void>
}
