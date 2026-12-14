// Advanced per-app choices: a Home Screen name, a complete replacement main bundle identifier, and whether optional extensions are removed.
// They are validated here as well as at the rpc boundary because Engine callers are not always the UI.
import type {
  AppSource,
  InstallCustomization
} from '@installer/domain/types.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'
import {
  type IpaInspection,
  isOptionalExtension,
  planSideloadIdentity,
  type SideloadIdentityPlan
} from '@signet/signer'

export const CUSTOM_BUNDLE_ID_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/
export const CUSTOM_BUNDLE_ID_MAX_LENGTH = 155
export const CUSTOM_DISPLAY_NAME_MAX_LENGTH = 100

const CONTROL_CHARACTER = /\p{Cc}/u

const invalid = (reason: string) =>
  new SignetError(ErrorCode.InvalidBundle, {
    message: `the custom app ${reason} is invalid`,
    data: { reason: `custom-${reason}` }
  })

/** Trimmed customization with invalid input refused; undefined when every field is empty. */
export const normalizeInstallCustomization = (
  input: InstallCustomization | undefined
): InstallCustomization | undefined => {
  if (!input) return undefined
  const displayName = input.displayName?.trim()
  const bundleId = input.bundleId?.trim()
  if (
    displayName &&
    (displayName.length > CUSTOM_DISPLAY_NAME_MAX_LENGTH ||
      CONTROL_CHARACTER.test(displayName))
  )
    throw invalid('name')
  if (
    bundleId &&
    (bundleId.length > CUSTOM_BUNDLE_ID_MAX_LENGTH ||
      !CUSTOM_BUNDLE_ID_PATTERN.test(bundleId))
  )
    throw invalid('bundle identifier')

  const stripExtensions = input.stripExtensions === true ? true : undefined
  const cleaned = compact({ displayName, bundleId, stripExtensions })

  return cleaned.displayName || cleaned.bundleId || cleaned.stripExtensions
    ? cleaned
    : undefined
}

/** The choices attached to this source; a kept app carries them in its installed record. */
export const customizationOf = (
  source: AppSource
): InstallCustomization | undefined =>
  source.customize ??
  (source.kind === 'installed' ? source.record.customize : undefined)

/**
 * The choices Signet can actually apply. A catalog app whose extensions are required keeps them even when an
 * Engine caller asked for optional extensions to be stripped; stripping them would break the installed app.
 */
export const effectiveCustomizationOf = (
  source: AppSource,
  extensionsRequired = false
): InstallCustomization | undefined => {
  const customize = customizationOf(source)
  if (!extensionsRequired || !customize?.stripExtensions) return customize

  const kept = compact({
    displayName: customize.displayName,
    bundleId: customize.bundleId
  })

  return kept.displayName || kept.bundleId ? kept : undefined
}

/** Signet's default identity, or the validated custom one; the custom display name names the main App ID. */
export const identityFor = (
  inspection: IpaInspection,
  teamId: string,
  customize: InstallCustomization | undefined,
  catalogIncreasedMemoryLimit = false
): SideloadIdentityPlan => {
  const cleaned = normalizeInstallCustomization(customize)
  const effective = cleaned?.stripExtensions
    ? {
        ...inspection,
        nested: inspection.nested.filter(
          (bundle) => !isOptionalExtension(bundle)
        )
      }
    : inspection
  const planned = planSideloadIdentity(effective, teamId, cleaned?.bundleId)
  const [memoryMain, ...memoryNested] = planned.bundles
  const identity =
    catalogIncreasedMemoryLimit && memoryMain
      ? {
          ...planned,
          bundles: [
            { ...memoryMain, increasedMemoryLimit: true },
            ...memoryNested
          ]
        }
      : planned
  if (!cleaned?.displayName) return identity
  const [main, ...nested] = identity.bundles
  if (!main) return identity

  return {
    ...identity,
    bundles: [{ ...main, name: cleaned.displayName }, ...nested]
  }
}
