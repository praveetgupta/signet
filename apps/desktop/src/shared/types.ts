/** The operating-system login item as the page may know it; approval is a macOS state. */
export type LoginAtLoginState = 'on' | 'off' | 'approval-needed' | 'unavailable'

/** The narrow background-mode bridge available to the page. */
export type BackgroundModeBridge = {
  isEnabled(): Promise<boolean>
  setEnabled(enabled: boolean): Promise<void>
  /** Sets the tray menu's one app-owned label; main still validates and bounds it. */
  setOpenLabel(label: string): Promise<void>
  /** Shows and focuses the window because a hidden run needs the user's answer. */
  reveal(): Promise<void>
  loginState(): Promise<LoginAtLoginState>
  setLoginEnabled(enabled: boolean): Promise<LoginAtLoginState>
}
