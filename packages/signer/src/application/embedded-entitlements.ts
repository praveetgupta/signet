import type { EntitlementsInput } from '@signer/application/types.ts'
import {
  CSSLOT_DER_ENTITLEMENTS,
  CSSLOT_ENTITLEMENTS,
  findBlob,
  parseSuperBlob
} from '@signer/domain/blobs/index.ts'
import { DEFAULT_SIGNER_LIMITS } from '@signer/domain/config.ts'
import { parseMachO } from '@signer/domain/macho/parse.ts'
import type { SignerLimits } from '@signer/domain/types.ts'
import { isPlistDict, parseXmlPlist } from '@signet/kernel'

export type EmbeddedEntitlementsResult =
  | { readonly kind: 'present'; readonly entitlements: EntitlementsInput }
  | { readonly kind: 'none' }
  | { readonly kind: 'unreadable' }

/**
 * Whether a signed executable carries readable XML entitlements. `none` means unsigned or signed without an
 * entitlement slot; `unreadable` means malformed input or DER-only entitlements Signet cannot inspect yet.
 */
export const inspectEmbeddedEntitlements = (
  executable: Uint8Array | undefined,
  limits: SignerLimits = DEFAULT_SIGNER_LIMITS
): EmbeddedEntitlementsResult => {
  if (!executable) return { kind: 'unreadable' }
  try {
    const slice = parseMachO(executable, limits.machO).slices[0]
    const sig = slice?.codeSignature
    if (!slice || !sig) return { kind: 'none' }
    const entries = parseSuperBlob(
      slice.bytes.subarray(sig.dataoff, sig.dataoff + sig.datasize)
    )
    const blob = findBlob(entries, CSSLOT_ENTITLEMENTS)
    if (!blob)
      return findBlob(entries, CSSLOT_DER_ENTITLEMENTS)
        ? { kind: 'unreadable' }
        : { kind: 'none' }
    const bytes = blob.slice(8)
    const dict = parseXmlPlist(bytes, limits.plist)

    return isPlistDict(dict)
      ? { kind: 'present', entitlements: { bytes, dict } }
      : { kind: 'unreadable' }
  } catch {
    return { kind: 'unreadable' }
  }
}

/**
 * Entitlements currently embedded in a signed executable (slot 5): the exact plist bytes and the
 * parsed dict. `undefined` for unsigned binaries, malformed signatures or binaries without entitlements.
 */
export const embeddedEntitlements = (
  executable: Uint8Array | undefined,
  limits: SignerLimits = DEFAULT_SIGNER_LIMITS
): EntitlementsInput | undefined => {
  const result = inspectEmbeddedEntitlements(executable, limits)

  return result.kind === 'present' ? result.entitlements : undefined
}
