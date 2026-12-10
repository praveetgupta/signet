// Getting a catalog app's IPA: resolve the release (the requested channel, else the one recommended for this
// iOS version), then download it. The download is checksum-verified, which is what makes it trusted.
import type { FlowRuntime } from '@installer/application/runtime.ts'
import { StepLabel } from '@installer/domain/labels.ts'
import { StepWeight } from '@installer/domain/step-weights.ts'
import type { AppSource, InstallState } from '@installer/domain/types.ts'
import type { Step } from '@installer/pipeline/types.ts'
import {
  appStepId,
  jobAt,
  required,
  updateJob
} from '@installer/steps/app-job.ts'
import {
  compact,
  ErrorCode,
  SignetError,
  urlWithoutSecrets
} from '@signet/kernel'

const catalogSource = (
  state: InstallState,
  index: number
): Extract<AppSource, { kind: 'catalog' }> => {
  const { source } = jobAt(state, index)
  if (source.kind === 'catalog') return source
  throw new SignetError(ErrorCode.Unexpected, {
    message: 'only catalog apps are downloaded'
  })
}

const urlSource = (
  state: InstallState,
  index: number
): Extract<AppSource, { kind: 'url' }> => {
  const { source } = jobAt(state, index)
  if (source.kind === 'url') return source
  throw new SignetError(ErrorCode.Unexpected, {
    message: 'only direct links use this download'
  })
}

export const resolveReleaseStep = (
  runtime: FlowRuntime,
  index: number
): Step<InstallState> => ({
  id: appStepId('resolve', index),
  labelKey: StepLabel.resolve,
  weight: StepWeight.check,
  idempotent: true,
  run: async (state, context) => {
    const { catalog } = runtime.deps
    const source = catalogSource(state, index)
    const channel =
      source.channel ??
      (await catalog.recommendedChannel(source.appId, state.device?.iosVersion))
    const release = await catalog.resolve(
      source.appId,
      channel,
      context.signal,
      source.releaseVersion ?? source.version
    )
    context.detail({
      kind: 'release',
      version: release.version,
      channel: release.channel
    })

    return updateJob(state, index, { release })
  }
})

export const downloadStep = (
  runtime: FlowRuntime,
  index: number
): Step<InstallState> => ({
  id: appStepId('download', index),
  labelKey: StepLabel.download,
  weight: StepWeight.download,
  idempotent: true,
  run: async (state, context) => {
    const release = required(jobAt(state, index).release, 'release')
    const started = runtime.deps.clock.now().getTime()
    const { file, sha256, cached } = await runtime.deps.catalog.download(
      release,
      {
        onProgress: ({ received, total }) =>
          context.progress(
            total ? received / total : 0,
            compact({
              received,
              total,
              elapsedMs: runtime.deps.clock.now().getTime() - started
            })
          ),
        signal: context.signal
      }
    )
    context.detail({ kind: 'download', bytes: file.size, cached })

    return updateJob(state, index, {
      file,
      trust: { kind: 'catalog', appId: release.appId, sha256 }
    })
  }
})

/** A user-supplied direct link, downloaded inside the run so large files have real progress and cancellation. */
export const downloadDirectStep = (
  runtime: FlowRuntime,
  index: number
): Step<InstallState> => ({
  id: appStepId('download', index),
  labelKey: StepLabel.download,
  weight: StepWeight.download,
  idempotent: true,
  run: async (state, context) => {
    const source = urlSource(state, index)
    const directDownloads = runtime.deps.directDownloads
    if (!directDownloads)
      throw new SignetError(ErrorCode.DownloadFailed, {
        message: 'this host cannot download direct links',
        data: { reason: 'unsupported-host' }
      })
    const started = runtime.deps.clock.now().getTime()
    const { file, cached } = await directDownloads.download(
      compact({ url: source.url, sha256: source.sha256 }),
      {
        onProgress: ({ received, total }) =>
          context.progress(
            total ? received / total : 0,
            compact({
              received,
              total,
              elapsedMs: runtime.deps.clock.now().getTime() - started
            })
          ),
        signal: context.signal
      }
    )
    context.detail({
      kind: 'download',
      bytes: file.size,
      cached,
      verified: source.sha256 !== undefined
    })

    return updateJob(state, index, {
      file,
      source: { ...source, url: urlWithoutSecrets(source.url) }
    })
  }
})
