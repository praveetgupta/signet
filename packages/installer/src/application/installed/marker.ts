// Signet's mark on an app it installs: an `Signet` dictionary in the app's Info.plist with its original bundle id,
// its final sideloaded identity and where it came from. It travels with the app, so Signet on any computer can tell
// its apps apart and refresh them from where they came from, even without the IPA it kept on the first computer.
import type {
  AppJob,
  AppMarker,
  AppOrigin,
  InstallCustomization
} from '@installer/domain/types.ts'
import type { Channel } from '@signet/catalog'
import {
  compact,
  createDict,
  isPlistDict,
  type PlistDict,
  type PlistValue,
  urlWithoutSecrets
} from '@signet/kernel'
import type { BundleAddition, BundleAdditions } from '@signet/signer'

export const MARKER_KEY = 'Signet'
const MARKER_VERSION = 1
const MAIN_BUNDLE = ''

/** Where the job's app came from, as it's remembered and marked. */
export const originOf = (job: AppJob): AppOrigin => {
  const { source } = job

  if (source.kind === 'catalog')
    return compact({
      kind: 'catalog' as const,
      appId: source.appId,
      channel: job.release?.channel ?? source.channel,
      releaseVersion: job.release?.version,
      releaseSha256: job.release?.sha256
    })
  if (source.kind === 'installed') return source.record.origin
  if (source.kind === 'url')
    return { kind: 'url', url: urlWithoutSecrets(source.url) }

  return source.origin ?? { kind: 'file', name: source.file.name }
}

const originDict = (origin: AppOrigin): PlistDict => {
  if (origin.kind === 'catalog')
    return createDict(
      Object.entries(
        compact({
          Kind: 'catalog',
          AppID: origin.appId,
          Channel: origin.channel,
          ReleaseVersion: origin.releaseVersion,
          ReleaseSHA256: origin.releaseSha256
        })
      )
    )
  if (origin.kind === 'url')
    return createDict([
      ['Kind', 'url'],
      ['URL', origin.url]
    ])

  return createDict([
    ['Kind', 'file'],
    ['Name', origin.name]
  ])
}

/** The mark written into the app's Info.plist; the certificate is the one the app is signed with. */
export const markerFor = (
  originalBundleId: string,
  origin: AppOrigin,
  certificateSerial: string | undefined,
  options: {
    readonly customize?: InstallCustomization | undefined
    readonly bundleId?: string | undefined
    readonly teamId?: string | undefined
  } = {}
): PlistDict =>
  createDict([
    ['Version', MARKER_VERSION],
    ['OriginalBundleID', originalBundleId],
    ['Origin', originDict(origin)],
    ...(options.bundleId ? [['BundleID', options.bundleId] as const] : []),
    ...(options.teamId ? [['TeamID', options.teamId] as const] : []),
    ...(certificateSerial
      ? [['CertificateSerial', certificateSerial] as const]
      : []),
    ...(options.customize?.displayName
      ? [['DisplayName', options.customize.displayName] as const]
      : []),
    ...(options.customize?.stripExtensions
      ? [['StripExtensions', true] as const]
      : [])
  ])

const text = (dict: PlistDict, key: string): string | undefined => {
  const value = dict[key]

  return typeof value === 'string' && value !== '' ? value : undefined
}

const readOrigin = (dict: PlistDict): AppOrigin | undefined => {
  const kind = text(dict, 'Kind')
  const appId = text(dict, 'AppID')
  const url = text(dict, 'URL')
  const name = text(dict, 'Name')
  const channel = text(dict, 'Channel')
  const releaseVersion = text(dict, 'ReleaseVersion')
  const releaseSha256 = text(dict, 'ReleaseSHA256')

  if (kind === 'catalog' && appId) {
    const origin: {
      kind: 'catalog'
      appId: string
      channel?: Channel
      releaseVersion?: string
      releaseSha256?: string
    } = { kind: 'catalog', appId }
    if (channel === 'stable' || channel === 'nightly') origin.channel = channel
    if (releaseVersion) origin.releaseVersion = releaseVersion
    if (releaseSha256) origin.releaseSha256 = releaseSha256

    return origin
  }
  if (kind === 'url' && url) {
    try {
      // Marks written before query strings were dropped may still hold a signed token; do not carry it forward.
      return { kind: 'url', url: urlWithoutSecrets(url) }
    } catch {
      return undefined
    }
  }
  if (kind === 'file' && name) return { kind: 'file', name }

  return undefined
}

/** The identity a current mark claims, before the signing team is known: enough to recognise a customized app. */
export const readMarkerIdentity = (
  raw: PlistDict,
  bundleId: string
):
  | {
      readonly originalBundleId: string
      readonly teamId?: string | undefined
    }
  | undefined => {
  const marker: PlistValue | undefined = raw[MARKER_KEY]

  if (!isPlistDict(marker)) return undefined

  const originalBundleId = text(marker, 'OriginalBundleID')
  if (!originalBundleId || text(marker, 'BundleID') !== bundleId)
    return undefined

  return compact({
    originalBundleId,
    teamId: text(marker, 'TeamID')
  })
}

/**
 * Signet's mark on an installed app (its Info.plist as the device returned it), if it has one. The mark comes from
 * the app itself, so it counts only when its recorded team and final bundle ID name the app it's in. A mark
 * claiming another app is ignored.
 */
export const readMarker = (
  raw: PlistDict,
  installed: { readonly bundleId: string; readonly teamId: string }
): AppMarker | undefined => {
  const marker: PlistValue | undefined = raw[MARKER_KEY]

  if (!isPlistDict(marker)) return undefined

  const originalBundleId = text(marker, 'OriginalBundleID')
  const origin = isPlistDict(marker.Origin)
    ? readOrigin(marker.Origin)
    : undefined

  if (!(originalBundleId && origin)) return undefined
  const defaultBundleId = `${originalBundleId}.${installed.teamId}`
  const markedBundleId = text(marker, 'BundleID') ?? defaultBundleId
  const markedTeamId = text(marker, 'TeamID')
  if (markedTeamId && markedTeamId !== installed.teamId) return undefined
  if (installed.bundleId !== markedBundleId) return undefined

  const certificateSerial = text(marker, 'CertificateSerial')
  const customize: {
    bundleId?: string
    displayName?: string
    stripExtensions?: boolean
  } = {}
  if (markedBundleId !== defaultBundleId) customize.bundleId = markedBundleId
  const displayName = text(marker, 'DisplayName')
  if (displayName) customize.displayName = displayName
  if (marker.StripExtensions === true) customize.stripExtensions = true
  const withCustomization =
    customize.bundleId || customize.displayName || customize.stripExtensions
      ? { customize }
      : {}

  return {
    originalBundleId,
    origin,
    ...(certificateSerial ? { certificateSerial } : {}),
    ...withCustomization
  }
}

/** Adds the mark to the main app's Info.plist, next to anything else being added (SideStore's certificate). */
export const withMarker =
  (
    additions: BundleAdditions | undefined,
    marker: PlistDict
  ): BundleAdditions =>
  (bundles) => {
    const others = additions?.(bundles) ?? []
    const main = others.find((addition) => addition.bundlePath === MAIN_BUNDLE)
    const marked: BundleAddition = {
      ...main,
      bundlePath: MAIN_BUNDLE,
      infoPlist: createDict([
        ...Object.entries(main?.infoPlist ?? {}),
        [MARKER_KEY, marker]
      ])
    }

    return [...others.filter((addition) => addition !== main), marked]
  }
