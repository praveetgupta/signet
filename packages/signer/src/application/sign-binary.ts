import { hashAlgorithmsFor } from '@signer/application/policy.ts'
import {
  planSliceSignature,
  signPlannedSlice
} from '@signer/application/sign-slice.ts'
import type {
  SignBinaryOptions,
  SignedBinary,
  SignedSlice
} from '@signer/application/types.ts'
import { resolveLimits, resolvePolicy } from '@signer/domain/config.ts'
import { createFatImage } from '@signer/domain/macho/fat.ts'
import { parseMachO } from '@signer/domain/macho/parse.ts'
import type { SigningDeps } from '@signer/types.ts'

/** Signs a thin or universal Mach-O binary; output matches Apple codesign for the same inputs. */
export const signBinary = async (
  bytes: Uint8Array,
  options: SignBinaryOptions,
  deps: SigningDeps
): Promise<SignedBinary> => {
  const started = Date.now()
  options.signal?.throwIfAborted()
  const file = parseMachO(bytes, resolveLimits(options.limits).machO)
  const policy = resolvePolicy(options.policy)
  const algorithms = hashAlgorithmsFor(file.slices, policy.hashAlgorithms)
  const planned = file.slices.map((slice) =>
    planSliceSignature(slice, options, algorithms, policy)
  )
  const fat = file.fat
    ? createFatImage(
        file.fat,
        planned.map((slice) => slice.byteLength)
      )
    : undefined

  const signed: SignedSlice[] = []
  for (const [i, slice] of file.slices.entries()) {
    options.signal?.throwIfAborted()
    const plan = planned[i] as (typeof planned)[number]
    signed.push(
      await signPlannedSlice(
        slice,
        options,
        { algorithms, policy },
        deps,
        plan.plan,
        fat?.slices[i]
      )
    )
  }
  const output = fat ? fat.image : (signed[0]?.bytes ?? bytes)

  deps.logger.info('signed binary', {
    identifier: options.identifier,
    mode: options.signing.kind,
    slices: file.slices.length,
    algorithms,
    ms: Date.now() - started
  })
  return { bytes: output, cdhashes: signed.map((s) => s.cdhash) }
}
