import type { FileSource } from '@signet/kernel'

/**
 * Where downloaded IPAs and small validated catalog artifacts such as icons are kept (desktop: the app's cache
 * folder). Entries are written in full and verified before they become visible, so a half-finished download is
 * never returned.
 */
export type DownloadStore = {
  /** A completed entry, or `undefined`. */
  get(key: string): Promise<FileSource | undefined>
  /** Writes `stream` to `key`; `verify` runs after the last byte and before the entry is kept (throw to discard). */
  put(
    key: string,
    stream: ReadableStream<Uint8Array>,
    verify: () => Promise<void>
  ): Promise<FileSource>
  /** Incomplete bytes kept hidden for a later Range resume; never returned by `get`. */
  partial(key: string): Promise<FileSource | undefined>
  /**
   * Writes unverified bytes to the hidden partial entry: replacing it at `offset` 0, or appending at the end.
   * A stream failure deliberately keeps the bytes written so the caller can resume them after validation.
   */
  putPartial(
    key: string,
    stream: ReadableStream<Uint8Array>,
    offset: number
  ): Promise<void>
  /** Promotes the hidden partial entry after the caller has verified it. */
  completePartial(key: string): Promise<FileSource>
  deletePartial(key: string): Promise<void>
  delete(key: string): Promise<void>
}
