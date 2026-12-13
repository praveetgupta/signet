import { pairingAppPurposeKeys } from '@ui/features/install/prompts/constants.ts'

/** The original bundle ID, whether `bundleId` is stock or has the sideloading team suffix. */
const originalBundleId = (bundleId: string) => {
  if (Object.hasOwn(pairingAppPurposeKeys, bundleId)) return bundleId
  const withoutTeam = bundleId.slice(0, bundleId.lastIndexOf('.'))

  return Object.hasOwn(pairingAppPurposeKeys, withoutTeam)
    ? withoutTeam
    : bundleId
}

/** The words for what a known app does with the pairing file; undefined for an app Signet doesn't know. */
export const pairingAppPurposeKey = (bundleId: string) => {
  const original = originalBundleId(bundleId)

  return Object.hasOwn(pairingAppPurposeKeys, original)
    ? pairingAppPurposeKeys[original as keyof typeof pairingAppPurposeKeys]
    : undefined
}
