import { hashKey } from '@tanstack/react-query'

import type { RemotePlanInstallInput } from '@signet/rpc'
import { queryKeys } from '@ui/hooks/queries/query-keys.ts'

/**
 * The distinct plan inputs of a list and, for every original position, which distinct input it uses.
 * `useQueries` must not receive the same key twice, while duplicate rows still share the one result.
 */
export const dedupePlanInputs = (
  inputs: readonly (RemotePlanInstallInput | undefined)[]
): {
  readonly inputs: readonly RemotePlanInstallInput[]
  readonly indexes: readonly number[]
} => {
  const distinct: RemotePlanInstallInput[] = []
  const indexes: number[] = []
  const indexByHash = new Map<string, number>()

  inputs.forEach((input) => {
    if (!input) {
      indexes.push(-1)
      return
    }
    const hash = hashKey(queryKeys.planInstall(input))
    let index = indexByHash.get(hash)
    if (index === undefined) {
      index = distinct.length
      distinct.push(input)
      indexByHash.set(hash, index)
    }
    indexes.push(index)
  })

  return { inputs: distinct, indexes }
}
