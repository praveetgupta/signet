// The default IpaSigner: @signet/signer with an Apple development identity (key imported through WebCrypto,
// chain from the bundled Apple certificates).

import type { ScratchStore } from '@installer/domain/ports/scratch-store.ts'
import type { IpaSigner, SignRequest } from '@installer/domain/ports/types.ts'
import {
  KEY_ALGORITHM,
  SIGN_PROGRESS
} from '@installer/infrastructure/constants.ts'
import { compact, type FileSource, type Logger } from '@signet/kernel'
import {
  discoverBundles,
  type Hasher,
  inspectIpa,
  readIpa,
  resolveChain,
  resolveLimits,
  type SignerProgress,
  type SignIpaOptions,
  type SigningIdentity,
  type SigningSpool,
  signIpa
} from '@signet/signer'

/** Create the release closure away from the upload stream, so it cannot keep large bytes alive. */
const spooledFile = (
  scratch: ScratchStore,
  key: string,
  source: FileSource
): Awaited<ReturnType<SigningSpool['put']>> => ({
  source,
  release: () => scratch.delete(key)
})

/** Intermediate executable spool backed by the same private scratch store as the final IPA. */
const scratchSpool = (scratch: ScratchStore): SigningSpool => ({
  put: async (stream) => {
    const key = `signing/${globalThis.crypto.randomUUID()}.bin`
    const source = await scratch.put(key, stream)

    return spooledFile(scratch, key, source)
  }
})

const signingIdentity = async (
  request: SignRequest
): Promise<SigningIdentity> => {
  // A copy, because WebCrypto takes only buffers backed by a plain ArrayBuffer.
  const pkcs8 = new Uint8Array(request.privateKey)
  const privateKey = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    KEY_ALGORITHM,
    false,
    ['sign']
  )
  const { chain } = await resolveChain(
    request.certificate,
    compact({ signal: request.signal })
  )

  return { certificate: request.certificate, chain, privateKey }
}

const progressFraction = (event: SignerProgress): number => {
  if (event.stage === 'reading') return 0
  if (event.stage === 'reconciling') return SIGN_PROGRESS.reconciling
  if (event.stage === 'writing') return SIGN_PROGRESS.writing
  const span = SIGN_PROGRESS.signingEnd - SIGN_PROGRESS.reconciling

  return (
    SIGN_PROGRESS.reconciling +
    (span * (event.index + 1)) / Math.max(1, event.total)
  )
}

const signOptions = (
  request: SignRequest,
  identity: SigningIdentity
): SignIpaOptions =>
  compact({
    signing: { kind: 'identity' as const, identity, teamId: request.teamId },
    sideload: compact({
      teamId: request.teamId,
      newMainBundleId: request.newMainBundleId,
      certificate: request.certificate,
      profiles: request.profiles,
      appGroups: request.appGroups,
      deviceUdid: request.deviceUdid,
      stripExtensions: request.stripExtensions
    }),
    additions: request.additions,
    archive:
      request.compressionLevel === undefined
        ? undefined
        : { compressionLevel: request.compressionLevel },
    onProgress:
      request.onProgress &&
      ((event: SignerProgress) =>
        request.onProgress?.(progressFraction(event))),
    signal: request.signal
  })

export const createDefaultSigner = (
  logger: Logger,
  hasher?: Hasher,
  scratch?: ScratchStore
): IpaSigner => ({
  inspect: (file, signal) => inspectIpa(file, compact({ signal }), { logger }),
  bundles: async (file, signal) => {
    const limits = resolveLimits()
    const ipa = await readIpa(
      file,
      compact({
        logger,
        limits: limits.ipa,
        signal,
        cacheDigests: false
      })
    )

    return discoverBundles(ipa.app, limits)
  },
  sign: async (file, request) =>
    (
      await signIpa(
        file,
        signOptions(request, await signingIdentity(request)),
        compact({
          logger,
          hasher,
          spool: scratch ? scratchSpool(scratch) : undefined
        })
      )
    ).ipa
})
