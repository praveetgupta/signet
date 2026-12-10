import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import type {
  AppSource,
  InstallCustomization
} from '@ui/services/engine/types.ts'

const CONTROL_CHARACTER = /\p{Cc}/u
const BUNDLE_ID_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/

export type BundleProblem = 'invalid' | 'duplicate' | 'required'

/** The validation message for a bundle identifier in Customize. */
export const bundleProblemKey = (problem: BundleProblem): TranslationKey => {
  if (problem === 'duplicate') return 'preload.customize.duplicateBundle'
  if (problem === 'required') return 'preload.customize.copyNeedsBundle'

  return 'preload.customize.invalidBundle'
}

/** The choices on a preload source (Preload never uses an installed source). */
export const customizationOf = (
  source: AppSource | undefined
): InstallCustomization | undefined =>
  source && source.kind !== 'installed' ? source.customize : undefined

/** Empty fields mean the default; returned values are trimmed and exact. */
export const normalizeCustomization = (
  displayName: string,
  bundleId: string,
  stripExtensions = false
): InstallCustomization | undefined => {
  const cleaned: {
    displayName?: string
    bundleId?: string
    stripExtensions?: boolean
  } = {}
  const name = displayName.trim()
  const identifier = bundleId.trim()
  if (name) cleaned.displayName = name
  if (identifier) cleaned.bundleId = identifier
  if (stripExtensions) cleaned.stripExtensions = true

  return cleaned.displayName || cleaned.bundleId || cleaned.stripExtensions
    ? cleaned
    : undefined
}

/** The first validation problem in each field, if there is one. */
export const customizationProblems = (
  displayName: string,
  bundleId: string
): {
  readonly displayName?: TranslationKey
  readonly bundleId?: TranslationKey
} => {
  const name = displayName.trim()
  const identifier = bundleId.trim()

  return {
    ...(name.length > 100 || CONTROL_CHARACTER.test(name)
      ? { displayName: 'preload.customize.invalidName' as const }
      : {}),
    ...(identifier.length > 155 ||
    (identifier && !BUNDLE_ID_PATTERN.test(identifier))
      ? { bundleId: 'preload.customize.invalidBundle' as const }
      : {})
  }
}

/** Every final bundle identifier a row currently plans to use, when its plan is known. */
export const finalBundleIdsOf = (row: PreloadRow): readonly string[] => {
  const planned = row.plan?.identity.bundles.map((bundle) => bundle.identifier)
  if (planned?.length) return planned
  const custom = customizationOf(row.item.source)?.bundleId

  return custom ? [custom] : []
}

/** The main ID being tried plus the nested IDs its current extensions would take under it. */
const prospectiveBundleIdsOf = (
  row: PreloadRow | undefined,
  bundleId: string
): readonly string[] => {
  const identity = row?.plan?.identity
  if (!identity) return [bundleId]

  return [
    bundleId,
    ...identity.bundles
      .slice(1)
      .flatMap((bundle) =>
        bundle.identifier.startsWith(identity.newMainBundleId)
          ? [
              bundleId +
                bundle.identifier.slice(identity.newMainBundleId.length)
            ]
          : []
      )
  ]
}

/** Whether another row already plans to use this final bundle identifier. */
export const duplicateBundleId = (
  rows: readonly PreloadRow[],
  itemId: string,
  bundleId: string
): boolean => {
  const identifier = bundleId.trim()
  if (!identifier) return false

  const wanted = new Set(
    prospectiveBundleIdsOf(
      rows.find((row) => row.item.id === itemId),
      identifier
    )
  )

  return rows.some((row) => {
    if (row.item.id === itemId) return false
    return finalBundleIdsOf(row).some((bundleId) => wanted.has(bundleId))
  })
}
