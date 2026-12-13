import type { InstallPlan } from '@ui/services/engine/types.ts'

export type CapabilityFacts = InstallPlan['inspection']['capabilities']

export const CAPABILITY_LIST_LIMIT = 12

// Apple's key names are identifiers, not copy to translate; keeping them exact lets users compare the IPA's plist.
export const plistLabel = {
  info: 'Info.plist',
  background: 'UIBackgroundModes',
  requirements: 'UIRequiredDeviceCapabilities',
  bonjour: 'NSBonjourServices',
  accessory: 'UISupportedExternalAccessoryProtocols',
  queries: 'LSApplicationQueriesSchemes',
  urls: 'CFBundleURLTypes',
  tracking: 'NSPrivacyTracking',
  trackingDomains: 'NSPrivacyTrackingDomains',
  collectedData: 'NSPrivacyCollectedDataTypes',
  accessedApis: 'NSPrivacyAccessedAPITypes',
  transport: 'NSAppTransportSecurity',
  insecureHttp: 'NSExceptionAllowsInsecureHTTPLoads',
  entitlements: 'Entitlements'
} as const

/** Entitlements worth surfacing: ordinary signing identifiers are noise, while these change what the app can do. */
export const notableEntitlements = (
  capabilities: CapabilityFacts
): readonly string[] =>
  capabilities.activeEntitlementKeys.filter(
    (key) =>
      key !== 'com.apple.developer.team-identifier' &&
      (key.startsWith('com.apple.developer.') ||
        key === 'get-task-allow' ||
        key === 'aps-environment')
  )

const INCREASED_MEMORY_LIMIT =
  'com.apple.developer.kernel.increased-memory-limit'

/** Debugger support and increased memory have explicit provisioning handling; other active capabilities may not survive provisioning. */
export const capabilityProvisioningMayDrop = (
  capabilities: CapabilityFacts
): boolean =>
  notableEntitlements(capabilities).some(
    (key) => key !== 'get-task-allow' && key !== INCREASED_MEMORY_LIMIT
  )

const factGroups = (
  groups: readonly { label: string; values: readonly string[] }[]
) => groups.filter((group) => group.values.length > 0)

export const transportKeys = (capabilities: CapabilityFacts): string[] => {
  const security = capabilities.transportSecurity

  return [
    security.allowsArbitraryLoads ? 'NSAllowsArbitraryLoads' : undefined,
    security.allowsArbitraryLoadsForMedia
      ? 'NSAllowsArbitraryLoadsForMedia'
      : undefined,
    security.allowsArbitraryLoadsInWebContent
      ? 'NSAllowsArbitraryLoadsInWebContent'
      : undefined,
    security.allowsLocalNetworking ? 'NSAllowsLocalNetworking' : undefined
  ].filter((key): key is string => key !== undefined)
}

/** Network/file/link declarations, as their exact plist keys and values. */
export const networkFactGroups = (capabilities: CapabilityFacts) =>
  factGroups([
    { label: plistLabel.bonjour, values: capabilities.bonjourServices },
    {
      label: plistLabel.accessory,
      values: capabilities.externalAccessoryProtocols
    },
    { label: plistLabel.queries, values: capabilities.applicationQuerySchemes },
    { label: plistLabel.urls, values: capabilities.urlSchemes }
  ])

/** App Transport Security weakening, as its exact plist keys and values. */
export const securityFactGroups = (capabilities: CapabilityFacts) =>
  factGroups([
    { label: plistLabel.transport, values: transportKeys(capabilities) },
    {
      label: plistLabel.insecureHttp,
      values: capabilities.transportSecurity.insecureExceptionDomains
    }
  ])

/** Tracking-level values of a valid privacy manifest; collected data and accessed APIs need their richer per-entry display. */
export const privacyFactGroups = (
  manifest: NonNullable<CapabilityFacts['privacyManifest']>
) =>
  factGroups([
    {
      label: plistLabel.tracking,
      values: manifest.tracking ? ['true'] : []
    },
    { label: plistLabel.trackingDomains, values: manifest.trackingDomains }
  ])
