import type { FileSource } from '@signet/kernel'

export type HashAlgorithm = 'sha1' | 'sha256'

/** Incremental hashing for archive streams. */
export type IncrementalHash = {
  update(data: Uint8Array): void
  digest(): Uint8Array
}

/** Hashing used by the signer. Async so the fast WebCrypto path can be used everywhere. */
export type Hasher = {
  readonly kind: string
  /** A host-provided streaming hash, used for large archive members when available. */
  create?(algorithm: HashAlgorithm): IncrementalHash
  digest(algorithm: HashAlgorithm, data: Uint8Array): Promise<Uint8Array>
  /**
   * Hash `data` in `pageSize` chunks (code-directory page hashes). The last page is hashed
   * at its real length, never zero-padded.
   */
  digestPages(
    algorithm: HashAlgorithm,
    data: Uint8Array,
    pageSize: number
  ): Promise<Uint8Array[]>
}

/** Host storage for large signed executables while the rest of the bundle is processed. */
export type SigningSpool = {
  put(stream: ReadableStream<Uint8Array>): Promise<{
    readonly source: FileSource
    readonly release: () => Promise<void>
  }>
}
