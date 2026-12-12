export type ColorScheme = 'light' | 'dark'

/** The operating system Signet runs on, for fixes and shortcuts that differ by system. */
export type HostSystem = 'mac' | 'windows' | 'linux'

/** The operating system's light/dark preference, followed when the colour mode is `system`. */
export type ColorSchemeSource = {
  current: () => ColorScheme
  /** Calls `listener` whenever the OS preference changes; returns the unsubscribe function. */
  subscribe: (listener: (scheme: ColorScheme) => void) => () => void
}

export type LoginAtLoginState = 'on' | 'off' | 'approval-needed' | 'unavailable'

/** The desktop host's background behavior (closing hides it behind the tray/menu-bar icon; it may open at login). */
export type BackgroundModeHost = {
  isEnabled(): Promise<boolean>
  setEnabled(enabled: boolean): Promise<void>
  /** Sets the tray menu's app-owned Open label where the desktop host has one. */
  setOpenLabel?(label: string): Promise<void>
  /** Shows and focuses the desktop window because a hidden run needs the user's answer. */
  reveal?(): Promise<void>
  loginState?(): Promise<LoginAtLoginState>
  setLoginEnabled?(enabled: boolean): Promise<LoginAtLoginState>
}

/** A notification whose only job is to bring the user back when an unattended run needs them. */
export type AttentionNotificationsHost = {
  showAttention(input: {
    kind: 'automatic-refresh-question' | 'automatic-refresh-failed'
    title: string
    body: string
  }): Promise<boolean>
}
