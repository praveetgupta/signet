// Node's OpenSSL hashes for large signing inputs; much faster than the portable pure-JS fallback.
import { createHash } from 'node:crypto'

import type { HashAlgorithm, Hasher, IncrementalHash } from '@signet/signer'

const create = (algorithm: HashAlgorithm): IncrementalHash => {
  const hash = createHash(algorithm)

  return {
    update: (data) => hash.update(data),
    digest: () => hash.digest()
  }
}

const digest = (
  algorithm: HashAlgorithm,
  data: Uint8Array
): Promise<Uint8Array> =>
  Promise.resolve(createHash(algorithm).update(data).digest())

export const createNodeHasher = (): Hasher => ({
  kind: 'node',
  create,
  digest,
  digestPages: async (algorithm, data, pageSize) => {
    const pages: Uint8Array[] = []
    for (let offset = 0; offset < data.byteLength; offset += pageSize) {
      pages.push(
        await digest(
          algorithm,
          data.subarray(offset, Math.min(offset + pageSize, data.byteLength))
        )
      )
    }

    return pages
  }
})
