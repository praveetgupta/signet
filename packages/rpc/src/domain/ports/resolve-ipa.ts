import type { ExternalIpa } from '@rpc/domain/protocol/types.ts'
import type { FileSource } from '@signet/kernel'

/** Turns an IPA the UI named (a host-issued file id or a URL) into a readable file on the Engine's side. */
export type ResolveIpa = (
  ipa: ExternalIpa,
  signal: AbortSignal
) => Promise<FileSource>
