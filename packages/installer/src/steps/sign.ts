// Signs the app for the team and device. Only an app with a stated trust (a checksum-verified catalog release, or
// the user's approval) gets SideStore's certificate additions; the signed IPA waits in the scratch store
// until the install step deletes it.
import { loadTeamCertificate } from '@installer/application/certificate.ts'
import {
  effectiveCustomizationOf,
  normalizeInstallCustomization
} from '@installer/application/customization.ts'
import {
  markerFor,
  originOf,
  withMarker
} from '@installer/application/installed/marker.ts'
import type { FlowRuntime } from '@installer/application/runtime.ts'
import { StepLabel } from '@installer/domain/labels.ts'
import { StepWeight } from '@installer/domain/step-weights.ts'
import type {
  AppJob,
  InstallState,
  SignedIpa
} from '@installer/domain/types.ts'
import type { Step, StepContext } from '@installer/pipeline/types.ts'
import { sideStoreCertificateAdditions } from '@installer/sidestore/certificate.ts'
import {
  appStepId,
  jobAt,
  required,
  updateJob
} from '@installer/steps/app-job.ts'
import { SIGNED_PREFIX } from '@installer/steps/constants.ts'
import type { CertificateIdentity } from '@signet/apple'
import { compact, createDict } from '@signet/kernel'
import type { BundleAddition, BundleAdditions } from '@signet/signer'
import { CF_BUNDLE_DISPLAY_NAME, CF_BUNDLE_NAME } from '@signet/signer'

const certificateAdditions = (
  job: AppJob,
  identity: CertificateIdentity,
  der: Uint8Array
): BundleAdditions | undefined =>
  job.trust &&
  sideStoreCertificateAdditions(
    {
      certificate: der,
      privateKey: identity.privateKey,
      serialNumber: identity.certificate.serialNumber,
      machineId: identity.certificate.machineId
    },
    job.trust
  )

const mergeAddition = (
  current: BundleAddition,
  addition: BundleAddition
): BundleAddition => {
  const merged: {
    bundlePath: string
    files?: Map<string, Uint8Array>
    infoPlist?: ReturnType<typeof createDict>
  } = { bundlePath: current.bundlePath }
  if (current.files || addition.files)
    merged.files = new Map([
      ...(current.files ? [...current.files] : []),
      ...(addition.files ? [...addition.files] : [])
    ])
  const info = {
    ...(current.infoPlist ?? {}),
    ...(addition.infoPlist ?? {})
  }
  if (Object.keys(info).length > 0)
    merged.infoPlist = createDict(Object.entries(info))

  return merged
}

/** Applies independent additions in order, merging files and Info.plist keys when they touch the same bundle. */
const composeAdditions = (
  ...additions: readonly (BundleAdditions | undefined)[]
): BundleAdditions | undefined => {
  const present = additions.filter((addition) => addition !== undefined)
  if (present.length === 0) return undefined

  return (bundles) => {
    const merged = new Map<string, BundleAddition>()
    for (const addition of present.flatMap((apply) => apply(bundles))) {
      const current = merged.get(addition.bundlePath)
      merged.set(
        addition.bundlePath,
        current ? mergeAddition(current, addition) : addition
      )
    }

    return [...merged.values()]
  }
}

/** Rewrites the app's Home Screen name before its signature seals the Info.plist. */
const displayNameAdditions = (
  customize: Parameters<typeof normalizeInstallCustomization>[0]
): BundleAdditions | undefined => {
  const displayName = normalizeInstallCustomization(customize)?.displayName
  if (!displayName) return undefined

  return () => [
    {
      bundlePath: '',
      infoPlist: createDict([
        [CF_BUNDLE_DISPLAY_NAME, displayName],
        [CF_BUNDLE_NAME, displayName]
      ])
    }
  ]
}

/** Whether the device is reached over Wi-Fi (then the signed IPA is compressed: less to send). */
const onWifi = async (runtime: FlowRuntime, udid: string): Promise<boolean> =>
  (await runtime.device(udid)).device.connectionType === 'network'

/**
 * Signs the job's IPA into the scratch store; also used by the install step when the signed copy is gone. A copy to
 * save on the computer (`forSaving`) never carries the certificate's private key (SideStore's additions), and is
 * always compressed: it's a file to keep, not to send.
 */
export const signToScratch = async (
  runtime: FlowRuntime,
  state: InstallState,
  index: number,
  context: StepContext,
  { forSaving = false }: { readonly forSaving?: boolean } = {}
): Promise<SignedIpa> => {
  const { signer, scratch } = runtime.deps
  const job = jobAt(state, index)
  const team = required(state.team, 'team')
  const identity = required(job.identity, 'identity plan')
  const owner = { accountId: state.accountId, team }
  const certificate = await loadTeamCertificate(
    runtime.deps,
    owner,
    required(state.certificateSerial, 'certificate')
  )
  const der = required(certificate.certificate.content, 'certificate content')
  const isCompressed = forSaving || (await onWifi(runtime, state.udid))
  const customize = effectiveCustomizationOf(
    job.source,
    job.extensionsRequired === true
  )
  const stream = await signer.sign(
    required(job.file, 'IPA file'),
    compact({
      teamId: team.id,
      certificate: der,
      privateKey: certificate.privateKey,
      newMainBundleId: identity.newMainBundleId,
      profiles: required(job.profiles, 'profiles'),
      appGroups: identity.appGroups,
      deviceUdid: state.udid,
      stripExtensions:
        normalizeInstallCustomization(customize)?.stripExtensions,
      // The app's custom name, SideStore's certificate (when it may have it), and Signet's mark.
      additions: withMarker(
        composeAdditions(
          forSaving ? undefined : certificateAdditions(job, certificate, der),
          displayNameAdditions(customize)
        ),
        markerFor(
          required(job.inspection, 'inspection').app.identifier,
          originOf(job),
          state.certificateSerial,
          {
            customize,
            bundleId: identity.newMainBundleId,
            teamId: required(state.team, 'team').id
          }
        )
      ),
      compressionLevel: isCompressed
        ? runtime.deps.config.wifiCompressionLevel
        : undefined,
      onProgress: (fraction: number) => context.progress(fraction),
      signal: context.signal
    })
  )
  const key = `${SIGNED_PREFIX}/${globalThis.crypto.randomUUID()}.ipa`

  return { key, file: await scratch.put(key, stream), compressed: isCompressed }
}

export const signStep = (
  runtime: FlowRuntime,
  index: number,
  options: { readonly forSaving?: boolean } = {}
): Step<InstallState> => ({
  id: appStepId('sign', index),
  labelKey: StepLabel.sign,
  weight: StepWeight.sign,
  run: async (state, context) => {
    const signed = await signToScratch(runtime, state, index, context, options)
    context.detail({
      kind: 'signed',
      bundles: required(jobAt(state, index).identity, 'identity plan').bundles
        .length,
      compressed: signed.compressed ?? false
    })

    return updateJob(state, index, { signed })
  }
})
