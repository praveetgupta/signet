import type { StatusTone } from '@ui/components/shell/types.ts'

/** Who publishes Signet, as the sidebar's credit names them. */
export const AUTHOR = 'Signet contributors'

/** The year the copyright notice names (the first release's). */
export const COPYRIGHT_YEAR = '2026'

/** The `main` element the skip link jumps to. */
export const MAIN_CONTENT_ID = 'main-content'

/** The Apple ID menu's "Add Apple ID…" item. */
export const ADD_APPLE_ID = 'add-apple-id'

/** The device menu's "Open Devices" item. */
export const OPEN_DEVICES = 'open-devices'

/** The device menu's "Pair Apple TV or Vision Pro…" item. */
export const PAIR_BY_CODE = 'pair-by-code'

// The router marks the current route with `aria-current="page"`; the styling keys off that attribute.
export const LINK_CLASSES = [
  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted outline-none',
  'hover:bg-default hover:text-foreground',
  'focus-visible:ring-2 focus-visible:ring-focus',
  'aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent-soft-foreground'
].join(' ')

/** A status dot's colour. */
export const statusDotClasses = {
  ready: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  off: 'bg-muted'
} as const satisfies Record<StatusTone, string>

/** A status said in words next to a picker's value, in its tone's colour. */
export const statusTextClasses = {
  ready: 'text-success',
  warning: 'text-warning-soft-foreground',
  danger: 'text-danger-soft-foreground',
  off: 'text-muted'
} as const satisfies Record<StatusTone, string>

export const PICKER_TRIGGER_CLASSES = [
  'flex min-w-0 items-center gap-2 rounded-full border border-border/80 bg-surface-secondary/80 px-3 py-2 text-sm shadow-sm outline-none',
  'hover:bg-surface-tertiary focus-visible:ring-2 focus-visible:ring-focus'
].join(' ')

/** The app icon's colours (`apps/desktop/build/icon.svg`), for the mark in the top bar. */
export const logoColors = {
  tileFrom: '#0a84ff',
  tileTo: '#bf5af2',
  sparkFrom: '#ffffff',
  sparkTo: '#ffffff',
  phone: '#ffffff'
} as const
