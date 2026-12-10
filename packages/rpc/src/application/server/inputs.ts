// Wire inputs into Engine inputs: picked IPAs become files that remember where they came from, catalog apps and
// direct links stay downloadable sources so their flows can show real download steps, an installed app becomes its
// kept IPA (Refresh), and optional fields lose their `undefined`s.

import type {
  InstallAppsCall,
  PlanInstallCall,
  RefreshAppsCall
} from '@rpc/application/server/types.ts'
import type { ResolveIpa } from '@rpc/domain/ports/resolve-ipa.ts'
import type { IpaSource } from '@rpc/domain/protocol/types.ts'
import type {
  AppSource,
  Engine,
  InstallAppsInput,
  InstallCustomization,
  PlanInstallInput,
  RefreshAppsInput
} from '@signet/installer'
import { compact, isSignetError, SignetError } from '@signet/kernel'

/** What turning a named IPA into a source needs: the resolver, the Engine (for kept IPAs) and the device. */
export type SourceContext = {
  readonly resolveIpa: ResolveIpa
  readonly engine: Engine
  readonly udid: string
}

export const exactCustomization = (
  customize:
    | {
        readonly displayName?: string | undefined
        readonly bundleId?: string | undefined
        readonly stripExtensions?: boolean | undefined
      }
    | undefined
): InstallCustomization | undefined => {
  if (!customize) return undefined
  const cleaned: {
    displayName?: string
    bundleId?: string
    stripExtensions?: boolean
  } = {}
  if (customize.displayName) cleaned.displayName = customize.displayName
  if (customize.bundleId) cleaned.bundleId = customize.bundleId
  if (customize.stripExtensions) cleaned.stripExtensions = true

  return cleaned.displayName || cleaned.bundleId || cleaned.stripExtensions
    ? cleaned
    : undefined
}

export const toAppSource = async (
  source: IpaSource,
  context: SourceContext,
  signal: AbortSignal
): Promise<AppSource> => {
  if (source.kind === 'catalog')
    return compact({
      kind: source.kind,
      appId: source.appId,
      channel: source.channel,
      version: source.version,
      releaseVersion: source.releaseVersion,
      customize: exactCustomization(source.customize)
    })
  if (source.kind === 'installed')
    return context.engine.installedSource(context.udid, source.bundleId)

  if (source.kind === 'url')
    return compact({
      kind: 'url' as const,
      url: source.url,
      sha256: source.sha256,
      replaces: source.replaces,
      version: source.version,
      customize: exactCustomization(source.customize)
    })

  const file = await context.resolveIpa(source, signal)

  return compact({
    kind: 'file' as const,
    file,
    origin: { kind: 'file' as const, name: file.name },
    replaces: source.replaces,
    version: source.version,
    customize: exactCustomization(source.customize)
  })
}

export const toPlanInstallInput = async (
  input: PlanInstallCall,
  context: Omit<SourceContext, 'udid'>,
  signal: AbortSignal
): Promise<PlanInstallInput> =>
  compact({
    ...input,
    source: await toAppSource(
      input.source,
      { ...context, udid: input.udid },
      signal
    )
  })

/** Marks an input-resolution failure with the app it belongs to, since it happens before the run has steps. */
const withSourceIndex = (error: unknown, index: number): unknown => {
  if (!isSignetError(error)) return error

  return new SignetError(error.code, {
    message: error.message,
    cause: error.cause,
    data: { ...error.data, sourceIndex: index }
  })
}

const toAppSources = async (
  input: InstallAppsCall,
  context: Omit<SourceContext, 'udid'>,
  signal: AbortSignal
): Promise<AppSource[]> => {
  const apps: AppSource[] = []

  // One at a time: a picked file or kept-IPA lookup can fail, and a failure should not leave others running.
  for (const [index, source] of input.apps.entries())
    try {
      apps.push(
        await toAppSource(source, { ...context, udid: input.udid }, signal)
      )
    } catch (error) {
      throw withSourceIndex(error, index)
    }

  return apps
}

/**
 * Save signed .ipa instead names its folder by the id the host's dialog gave it; the path never comes from the page.
 */
export const toInstallAppsInput = async (
  input: InstallAppsCall,
  context: Omit<SourceContext, 'udid'> & {
    readonly folderOf: (id: string) => string
  },
  signal: AbortSignal
): Promise<InstallAppsInput> => {
  const { save, ...rest } = input
  const folder = save ? context.folderOf(save.folderId) : undefined

  return compact({
    ...rest,
    apps: await toAppSources(input, context, signal),
    save:
      save && folder !== undefined
        ? {
            folder,
            apps: save.apps.filter((index) => index < input.apps.length)
          }
        : undefined
  })
}

export const toRefreshAppsInput = async (
  input: RefreshAppsCall,
  context: Omit<SourceContext, 'udid'>,
  signal: AbortSignal
): Promise<RefreshAppsInput> =>
  compact({ ...input, apps: await toAppSources(input, context, signal) })
