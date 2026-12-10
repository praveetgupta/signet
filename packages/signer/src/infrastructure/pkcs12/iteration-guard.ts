// A .p12 names its own key-derivation iteration count (the MAC's, and each encrypted bag's), and node-forge runs
// that many rounds of pure-JS hashing before it can even tell the password is wrong. A 100-byte file asking for two
// billion would hang the app. The counts are read here first, from the plaintext structure, and a file asking for
// more than any real exporter writes is refused.
import { forge } from '@signer/infrastructure/pkcs12/forge.ts'
import type { Asn1 } from '@signer/infrastructure/pkcs12/types.ts'

/** Real files use 1 to 100,000 (Keychain Access, OpenSSL 3 and Windows write at most that). */
export const MAX_PKCS12_ITERATIONS = 1_000_000

const TAG_INTEGER = 2
const TAG_OCTET_STRING = 4
const TAG_SEQUENCE = 16
const MAX_DEPTH = 12

const isUniversal = (node: Asn1, type: number): boolean =>
  node.tagClass === 0 && node.type === type

const integerValue = (node: Asn1): number =>
  typeof node.value === 'string' && node.value.length <= 8
    ? node.value
        .split('')
        .reduce((total, char) => total * 256 + char.charCodeAt(0), 0)
    : Number.POSITIVE_INFINITY

/** The iteration count a node carries, if it is `{ salt OCTET STRING, iterations INTEGER, ... }` (PBE and PBKDF2 parameters) or a MacData. */
const iterationsOf = (node: Asn1): number | undefined => {
  if (!Array.isArray(node.value) || !isUniversal(node, TAG_SEQUENCE))
    return undefined
  const [first, second, third] = node.value
  if (
    first &&
    second &&
    isUniversal(first, TAG_OCTET_STRING) &&
    isUniversal(second, TAG_INTEGER)
  )
    return integerValue(second)
  // MacData: { DigestInfo, salt OCTET STRING, iterations INTEGER }
  if (
    second &&
    third &&
    isUniversal(second, TAG_OCTET_STRING) &&
    isUniversal(third, TAG_INTEGER)
  )
    return integerValue(third)
  return undefined
}

const tooMany = (node: Asn1, depth: number): boolean => {
  if (depth > MAX_DEPTH) return false
  const iterations = iterationsOf(node)
  if (iterations !== undefined && iterations > MAX_PKCS12_ITERATIONS)
    return true
  if (Array.isArray(node.value))
    return node.value.some((child) => tooMany(child, depth + 1))
  // The authSafe and plain (unencrypted) bags are DER inside an OCTET STRING.
  if (
    isUniversal(node, TAG_OCTET_STRING) &&
    typeof node.value === 'string' &&
    node.value.length > 4
  ) {
    try {
      return tooMany(forge.asn1.fromDer(node.value), depth + 1)
    } catch {
      return false
    }
  }
  return false
}

/** Whether any key-derivation iteration count in the file's plaintext structure is above the cap. */
export const asksForTooManyIterations = (pfx: Asn1): boolean => tooMany(pfx, 0)
