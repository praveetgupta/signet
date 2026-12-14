import type { Channel } from '@catalog/domain/types.ts'

/** A concrete, downloadable release of a catalog app. */
export type ResolvedRelease = {
  readonly appId: string
  readonly channel: Channel
  /** Release tag or version, e.g. "0.7.0" or "nightly". */
  readonly version: string
  readonly url: string
  readonly fileName: string
  readonly size?: number
  /** Expected SHA-256 (hex), from the manifest pin or GitHub's asset digest. Always present: unverifiable releases are never resolved. */
  readonly sha256: string
  /** Who supplied the expected checksum. Optional for older saved/test releases; strict consumers can require it. */
  readonly checksumSource?: 'manifest' | 'github-api' | 'github-html'
  readonly publishedAt?: Date
  /** Which location answered: the primary source or a mirror. */
  readonly from: 'primary' | 'mirror'
}
