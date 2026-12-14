// The read-only operating-system detail the preload may expose for user-initiated diagnostics. It is only an OS
// family and version: no account names, paths, environment variables or device identifiers.
export const SYSTEM_INFO_GLOBAL = 'signetSystemInfo'

export type SystemInfoBridge = {
  /** A short maintainer-facing detail such as "macOS 26.1"; suitable for a report field the user can edit. */
  readonly detail: string
}
