import type { AppleConfigOverrides, RemoteAppleConfig } from '@signet/apple'
import type { HttpClient, Logger } from '@signet/kernel'

export type AppleConfigCache = {
  /** When the signed configuration was fetched successfully. */
  readonly fetchedAt: number
  /** The exact signed JSON text; remote rollback checks compare it byte for byte after decoding. */
  readonly configText: string
  readonly bundle: Record<string, unknown>
  readonly config: RemoteAppleConfig
}

export type AppleConfigResult = {
  readonly source: 'default' | 'cache' | 'remote'
  readonly version?: number
  readonly overrides?: AppleConfigOverrides
}

export type AppleConfigDeps = {
  readonly http: HttpClient
  readonly cachePath: string
  readonly tufCachePath: string
  readonly logger: Logger
  readonly now?: () => number
  readonly startupBudgetMs?: number
  /** Every successful signed refresh, including one that finishes after startup's small foreground budget. */
  readonly onRemote?: (result: AppleConfigResult) => void
  /** sigstore-js's `verify`; replaced in tests. */
  readonly verifyBundle?: typeof import('sigstore').verify
}
