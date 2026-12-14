// A read-only preview of installing one app: what the IPA is, whether the device can run it, the identity it would
// get, the App IDs it needs against the budget, the free-app slots on the device and whether a certificate can be
// reused. Nothing is written to Apple or the device (a catalog app or direct link is downloaded into the
// download cache to be inspected).
import { catalogReviewFactsFor } from '@installer/application/catalog-source.ts'
import { createCertificateStore } from '@installer/application/certificate-store.ts'
import {
  effectiveCustomizationOf,
  identityFor
} from '@installer/application/customization.ts'
import { freeSlotsOnDevice } from '@installer/application/free-apps.ts'
import {
  createFlowRuntime,
  type FlowRuntime
} from '@installer/application/runtime.ts'
import { queryTeam } from '@installer/application/team.ts'
import { plannedIdentifiers } from '@installer/domain/app-id-budget.ts'
import type { AppSource } from '@installer/domain/types.ts'
import type {
  CertificateStatus,
  InstallPlan,
  PlanInstallInput,
  PlanInstallOptions,
  PlanInstallProgress
} from '@installer/engine/types.ts'
import { findSideStoreTarget } from '@installer/sidestore/target.ts'
import type { InstallerDeps } from '@installer/types.ts'
import type { DeveloperServices, Team } from '@signet/apple'
import {
  compact,
  ErrorCode,
  type FileSource,
  SignetError
} from '@signet/kernel'
import { checkCompatibility, type TargetDevice } from '@signet/signer'

type PlannedFile = {
  readonly file: FileSource
  readonly downloadSha256?: string
}

/** Tells the caller when the download is really finished, including when the server never sent a total. */
const forwardDownloadProgress = (
  onProgress: (progress: PlanInstallProgress) => void
) => {
  let latest: PlanInstallProgress | undefined

  return {
    onProgress: (progress: PlanInstallProgress): void => {
      latest = progress
      onProgress(progress)
    },
    complete: (): void => {
      if (latest && !latest.complete) onProgress({ ...latest, complete: true })
    }
  }
}

const sourceFile = async (
  deps: InstallerDeps,
  source: AppSource,
  options: PlanInstallOptions | undefined
): Promise<PlannedFile> => {
  const signal = options?.signal
  const forward = options?.onProgress
    ? forwardDownloadProgress(options.onProgress)
    : undefined
  const downloadOptions =
    signal || forward
      ? compact({ signal, onProgress: forward?.onProgress })
      : undefined
  if (source.kind === 'file' || source.kind === 'installed')
    return { file: source.file }
  if (source.kind === 'url') {
    if (!deps.directDownloads)
      throw new SignetError(ErrorCode.DownloadFailed, {
        message: 'this host cannot download direct links',
        data: { reason: 'unsupported-host' }
      })

    const download = await deps.directDownloads.download(
      compact({ url: source.url, sha256: source.sha256 }),
      downloadOptions
    )
    forward?.complete()

    return { file: download.file, downloadSha256: download.sha256 }
  }
  const channel =
    source.channel ?? (await deps.catalog.recommendedChannel(source.appId))

  const release = await deps.catalog.resolve(source.appId, channel, signal)
  const download = await deps.catalog.download(release, downloadOptions)
  forward?.complete()

  return { file: download.file }
}

const targetDevice = async (
  runtime: FlowRuntime,
  udid: string
): Promise<TargetDevice> => {
  const { info } = await (await runtime.device(udid)).check()

  return { iosVersion: info.productVersion, deviceClass: info.deviceClass }
}

const certificateStatus = async (
  deps: InstallerDeps,
  developer: DeveloperServices,
  input: PlanInstallInput,
  team: Team
): Promise<CertificateStatus> => {
  const stored = await createCertificateStore(deps.secrets, deps.logger).load(
    input.accountId,
    team.id
  )
  const listed = await developer.certificates(team)
  const reusable = listed.some(
    (certificate) =>
      certificate.serialNumber === stored?.certificate.serialNumber
  )

  return { stored: stored !== undefined, reusable, onTeam: listed.length }
}

const freeSlots = async (
  runtime: FlowRuntime,
  input: PlanInstallInput,
  team: Team,
  installing: string
) => {
  if (!team.isFree) return undefined
  const { config } = runtime.deps
  const rules = {
    freeTeamIds: new Set([team.id]),
    maxLifetimeMs: config.freeProfileMaxLifetimeMs
  }
  const { occupied } = await freeSlotsOnDevice(
    await runtime.device(input.udid),
    rules,
    installing
  )

  return { occupied, limit: config.freeAppLimit }
}

/** The version on the device of the app this would install (its sideload bundle ID), if it is there. */
const installedVersion = async (
  runtime: FlowRuntime,
  udid: string,
  bundleId: string
): Promise<string | undefined> => {
  const app = (await (await runtime.device(udid)).lookupApps([bundleId])).get(
    bundleId
  )

  return app?.shortVersion ?? app?.version
}

const buildPlan = async (
  runtime: FlowRuntime,
  input: PlanInstallInput,
  options: PlanInstallOptions | undefined
): Promise<InstallPlan> => {
  const { deps } = runtime
  const planned = await sourceFile(deps, input.source, options)
  const file = planned.file
  const inspection = await deps.signer.inspect(file)
  const compatibility = checkCompatibility(
    inspection,
    await targetDevice(runtime, input.udid)
  )
  const developer = await runtime.developer(input.accountId)
  const team = await queryTeam(deps, developer, {
    accountId: input.accountId,
    requested: input.teamId
  })
  const { extensionsRequired, increasedMemoryLimit } =
    await catalogReviewFactsFor(deps.catalog, input.source, options?.signal)
  const identity = identityFor(
    inspection,
    team.id,
    effectiveCustomizationOf(input.source, extensionsRequired),
    increasedMemoryLimit
  )
  const slots = await freeSlots(runtime, input, team, identity.newMainBundleId)

  return compact({
    team,
    inspection,
    downloadSha256: planned.downloadSha256,
    compatibility,
    identity,
    installedVersion: await installedVersion(
      runtime,
      input.udid,
      identity.newMainBundleId
    ),
    appIds: await developer.planAppIds(team, plannedIdentifiers([identity])),
    freeSlots: slots,
    certificate: await certificateStatus(deps, developer, input, team),
    sharesCertificate:
      findSideStoreTarget(await deps.signer.bundles(file)) !== undefined
  })
}

export const planInstall = async (
  deps: InstallerDeps,
  input: PlanInstallInput,
  options?: PlanInstallOptions
): Promise<InstallPlan> => {
  const runtime = createFlowRuntime(deps, compact({ signal: options?.signal }))
  try {
    return await buildPlan(runtime, input, options)
  } finally {
    await runtime.close()
  }
}
