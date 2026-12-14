// The identities a sideloaded app takes under a team (signer-spec §8.1–8.2), planned from an inspection.

import { rewriteNestedId } from '@signer/domain/bundle/info-plist.ts'
import type { IdentityRewrite } from '@signer/domain/bundle/types.ts'
import {
  APP_GROUP_PREFIX,
  INCREASED_DEBUGGING_MEMORY_LIMIT,
  INCREASED_MEMORY_LIMIT
} from '@signer/domain/entitlements/names.ts'
import type {
  BundleIdentity,
  IpaInspection,
  SideloadIdentityPlan
} from '@signer/domain/sideload/types.ts'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

const declaredAppGroups = (inspection: IpaInspection): string[] => [
  ...new Set([...inspection.appGroups, ...inspection.altAppGroups])
]

/** New bundle IDs, App ID names and the app group for installing `inspection` under `teamId`. */
export const planSideloadIdentity = (
  inspection: IpaInspection,
  teamId: string,
  replacementMainBundleId?: string
): SideloadIdentityPlan => {
  const newMainBundleId =
    replacementMainBundleId ?? `${inspection.app.identifier}.${teamId}`
  const rewrite: IdentityRewrite = {
    oldMainId: inspection.app.identifier,
    newMainId: newMainBundleId,
    appGroups: new Map()
  }
  const declared = (
    keys: readonly string[] | undefined,
    key: string
  ): true | undefined => (keys?.includes(key) === true ? true : undefined)
  const bundles: BundleIdentity[] = [
    compact({
      identifier: newMainBundleId,
      name: inspection.app.name,
      increasedMemoryLimit: declared(
        inspection.app.activeEntitlementKeys,
        INCREASED_MEMORY_LIMIT
      ),
      increasedDebuggingMemoryLimit: declared(
        inspection.app.activeEntitlementKeys,
        INCREASED_DEBUGGING_MEMORY_LIMIT
      ),
      capabilities: inspection.app.capabilities
    }),
    ...inspection.nested.map((bundle) =>
      compact({
        identifier: rewriteNestedId(bundle.identifier, rewrite),
        name: bundle.name,
        increasedMemoryLimit: declared(
          bundle.activeEntitlementKeys,
          INCREASED_MEMORY_LIMIT
        ),
        increasedDebuggingMemoryLimit: declared(
          bundle.activeEntitlementKeys,
          INCREASED_DEBUGGING_MEMORY_LIMIT
        ),
        capabilities: bundle.capabilities
      })
    )
  ]
  const counts = new Map<string, number>()
  for (const bundle of bundles)
    counts.set(bundle.identifier, (counts.get(bundle.identifier) ?? 0) + 1)
  const duplicates = [...counts]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
  if (duplicates.length > 0)
    throw new SignetError(ErrorCode.DuplicateBundleIds, {
      message: 'two bundles in this app would use the same bundle identifier',
      data: { bundleIds: duplicates }
    })

  const oldGroups = declaredAppGroups(inspection)
  const appGroup =
    oldGroups.length > 0 ? `${APP_GROUP_PREFIX}${newMainBundleId}` : undefined
  const appGroups = new Map(
    appGroup ? oldGroups.map((group) => [group, appGroup]) : []
  )

  return compact({ newMainBundleId, bundles, appGroup, appGroups })
}
