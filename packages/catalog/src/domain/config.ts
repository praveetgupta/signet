// Catalog tunables, with the defaults the app ships with.

export type CatalogConfig = {
  /** Remote manifest; repaired without an app release inside the built-in apps' repository/URL trust boundary. */
  readonly manifestUrl: string
  readonly githubApi: string
  /** Largest download accepted (IPAs). */
  readonly maxDownloadBytes: number
  readonly requestTimeoutMs: number
  /** How long a fetched manifest is reused before fetching again. */
  readonly manifestTtlMs: number
  /** Largest app source (AltStore format) read. */
  readonly maxSourceBytes: number
  /** How long an app source's copy is reused before Preload reads it again (Refresh always does). */
  readonly sourceTtlMs: number
}

export const DEFAULT_CATALOG_CONFIG: CatalogConfig = {
  manifestUrl:
    'https://raw.githubusercontent.com/praveetgupta/signet/main/catalog/sources.json',
  githubApi: 'https://api.github.com',
  maxDownloadBytes: 2 * 1024 * 1024 * 1024,
  requestTimeoutMs: 30_000,
  manifestTtlMs: 60 * 60 * 1000,
  maxSourceBytes: 8 * 1024 * 1024,
  sourceTtlMs: 60 * 60 * 1000
}
