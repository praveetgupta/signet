// What an IPA declares about its identity, read before any Apple call.

import {
  CF_BUNDLE_DISPLAY_NAME,
  CF_BUNDLE_NAME,
  CF_BUNDLE_SHORT_VERSION,
  MINIMUM_OS_VERSION
} from '@signer/domain/bundle/info-keys.ts'
import { altAppGroupsOf } from '@signer/domain/bundle/info-plist.ts'
import { baseName } from '@signer/domain/bundle/tree.ts'
import type { CodeBundle } from '@signer/domain/bundle/types.ts'
import { stringsOf } from '@signer/domain/dict.ts'
import {
  APPLICATION_GROUPS,
  GROUP_ACTIVITIES,
  INCREASED_DEBUGGING_MEMORY_LIMIT,
  INCREASED_MEMORY_LIMIT,
  KEYCHAIN_ACCESS_GROUPS,
  SUSTAINED_EXECUTION
} from '@signer/domain/entitlements/names.ts'
import { isVersionAtLeast } from '@signer/domain/macho/version.ts'
import { deviceFamiliesOf } from '@signer/domain/sideload/device-families.ts'
import { provisioningCapabilities } from '@signer/domain/sideload/provisioning-capabilities.ts'
import type {
  InspectedApp,
  InspectedBundle,
  IpaInspection,
  NestedBundleKind
} from '@signer/domain/sideload/types.ts'
import { compact, type PlistDict, stringAt } from '@signet/kernel'

/** What the user sees: display name, else bundle name, else the executable's name. */
const bundleName = (bundle: CodeBundle): string =>
  stringAt(bundle.infoPlist, CF_BUNDLE_DISPLAY_NAME) ??
  stringAt(bundle.infoPlist, CF_BUNDLE_NAME) ??
  baseName(bundle.executable)

export const isNestedProvisioned = (
  bundle: CodeBundle
): bundle is CodeBundle & { readonly kind: NestedBundleKind } =>
  bundle.kind === 'appex' || bundle.kind === 'watch-app'

const higherVersion = (
  first: string | undefined,
  second: string | undefined
): string | undefined => {
  if (first === undefined) return second
  if (second === undefined) return first

  return isVersionAtLeast(first, second) ? first : second
}

const STRICT_BOOLEAN_ENTITLEMENTS = new Set([
  INCREASED_MEMORY_LIMIT,
  INCREASED_DEBUGGING_MEMORY_LIMIT,
  SUSTAINED_EXECUTION,
  GROUP_ACTIVITIES
])

export const activeEntitlementKeys = (
  entitlements: PlistDict | undefined
): readonly string[] | undefined =>
  entitlements
    ? Object.entries(entitlements)
        .filter(
          ([key, value]) =>
            value !== false &&
            (!STRICT_BOOLEAN_ENTITLEMENTS.has(key) || value === true)
        )
        .map(([key]) => key)
        .sort()
    : undefined

export const inspectedApp = (
  bundle: CodeBundle,
  path: string,
  architectures: readonly string[],
  deploymentTarget?: string,
  entitlements?: PlistDict
): InspectedApp => {
  const plistMinimum = stringAt(bundle.infoPlist, MINIMUM_OS_VERSION)

  return compact({
    path,
    identifier: bundle.identifier,
    name: bundleName(bundle),
    version: stringAt(bundle.infoPlist, CF_BUNDLE_SHORT_VERSION),
    minimumOSVersion: higherVersion(plistMinimum, deploymentTarget),
    deviceFamilies: deviceFamiliesOf(bundle.infoPlist),
    architectures,
    activeEntitlementKeys: activeEntitlementKeys(entitlements),
    capabilities: provisioningCapabilities(entitlements)
  })
}

export const inspectedBundle = (
  bundle: CodeBundle & { readonly kind: NestedBundleKind },
  entitlements?: PlistDict
): InspectedBundle =>
  compact({
    path: bundle.path,
    kind: bundle.kind,
    identifier: bundle.identifier,
    name: bundleName(bundle),
    activeEntitlementKeys: activeEntitlementKeys(entitlements),
    capabilities: provisioningCapabilities(entitlements)
  })

/** The groups the main app declares, in its entitlements and its Info.plist. */
export const declaredGroups = (
  main: CodeBundle,
  entitlements: PlistDict | undefined
): Pick<
  IpaInspection,
  'appGroups' | 'keychainAccessGroups' | 'altAppGroups'
> => ({
  appGroups: stringsOf(entitlements?.[APPLICATION_GROUPS]),
  keychainAccessGroups: stringsOf(entitlements?.[KEYCHAIN_ACCESS_GROUPS]),
  altAppGroups: altAppGroupsOf(main.infoPlist)
})
