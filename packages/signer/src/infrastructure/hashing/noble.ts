import { sha1 } from '@noble/hashes/legacy.js'
import { sha256 } from '@noble/hashes/sha2.js'

import { pageAt, pageCount } from '@signer/domain/ports/hasher.ts'
import type {
  HashAlgorithm,
  Hasher,
  IncrementalHash
} from '@signer/domain/ports/types.ts'

type CreatableHash = ((data: Uint8Array) => Uint8Array) & {
  create(): IncrementalHash
}

const HASH: Readonly<Record<HashAlgorithm, CreatableHash>> = {
  sha1: sha1 as CreatableHash,
  sha256: sha256 as CreatableHash
}

/** Pure-JS hasher: the fallback when WebCrypto is unavailable (slower). */
export const createNobleHasher = (): Hasher => ({
  kind: 'noble',
  create: (algorithm) => HASH[algorithm].create(),
  digest: async (algorithm, data) => HASH[algorithm](data),
  digestPages: async (algorithm, data, pageSize) =>
    Array.from({ length: pageCount(data.byteLength, pageSize) }, (_, i) =>
      HASH[algorithm](pageAt(data, i, pageSize))
    )
})
