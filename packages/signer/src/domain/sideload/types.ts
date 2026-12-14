import type { BundleKind } from '@signer/domain/bundle/types.ts'
import type { ErrorCode } from '@signet/kernel'

/** The device facts the check needs (lockdownd's `ProductVersion` and `DeviceClass`). */
export type TargetDevice = {
  /** The device's own OS version: iOS, tvOS or visionOS. */
  readonly iosVersion: string
  /** `iPhone`, `iPad`, `iPod`, `AppleTV`, `RealityDevice`; any other class is not checked. */
  readonly deviceClass?: string
}

/** Why the app cannot run on the device: what the app needs and what the device has. */
export type CompatibilityProblem =
  | {
      readonly code: typeof ErrorCode.UnsupportedIos
      readonly data: {
        readonly minimumOSVersion: string
        readonly iosVersion: string
      }
    }
  | {
      readonly code: typeof ErrorCode.UnsupportedDevice
      readonly data: {
        readonly deviceFamilies: readonly number[]
        readonly deviceClass: string
      }
    }
  | {
      readonly code: typeof ErrorCode.NoArm64Build
      readonly data: {
        readonly architectures: readonly string[]
        readonly supported: readonly string[]
      }
    }

export type Rule = (
  app: InspectedApp,
  device: TargetDevice
) => CompatibilityProblem | undefined

/** A capability the developer portal can provision for the executable. */
export type ProvisioningCapability =
  | { readonly kind: 'healthkit' }
  | { readonly kind: 'homekit' }
  | { readonly kind: 'inter-app-audio' }
  | { readonly kind: 'wireless-accessory-configuration' }
  | { readonly kind: 'push-notifications' }
  | { readonly kind: 'associated-domains' }
  | { readonly kind: 'siri' }
  | { readonly kind: 'multipath' }
  | { readonly kind: 'nfc-tag-reading' }
  | { readonly kind: 'hotspot' }
  | { readonly kind: 'access-wifi-information' }
  | { readonly kind: 'autofill-credential-provider' }
  | { readonly kind: 'game-center' }
  | { readonly kind: 'network-extensions' }
  | { readonly kind: 'personal-vpn' }
  | { readonly kind: 'classkit' }
  | { readonly kind: 'sign-in-with-apple' }
  | { readonly kind: 'wifi-aware' }
  | { readonly kind: 'low-latency-hls' }
  | { readonly kind: 'extended-virtual-addressing' }
  | { readonly kind: 'user-fonts' }
  | { readonly kind: 'sustained-execution' }
  | { readonly kind: 'group-activities' }
  | {
      readonly kind: 'data-protection'
      readonly level: 'complete' | 'unless-open' | 'until-first-auth'
    }

/** One App ID to register: the new bundle identifier and a display name. */
export type BundleIdentity = {
  readonly identifier: string
  readonly name: string
  /** Its original executable actively declares the kernel increased-memory entitlement. */
  readonly increasedMemoryLimit?: boolean
  /** Its original executable actively declares the kernel increased-debugging-memory entitlement. */
  readonly increasedDebuggingMemoryLimit?: boolean
  /** Portal capabilities the original executable declares and the account may be able to grant. */
  readonly capabilities?: readonly ProvisioningCapability[]
}

export type SideloadIdentityPlan = {
  /** `<original main ID>.<TEAMID>` by default, or the replacement main ID chosen for this install. */
  readonly newMainBundleId: string
  /** Main app first, then every provisioned nested bundle. */
  readonly bundles: readonly BundleIdentity[]
  /** `group.<newMainBundleId>`, when the app declares any app group. */
  readonly appGroup?: string
  /** Every declared app group → `appGroup` (for `ReconcileOptions.appGroups`). */
  readonly appGroups: ReadonlyMap<string, string>
}

export type NestedBundleKind = Extract<BundleKind, 'appex' | 'watch-app'>

/** Bounded display-safe string values of one entitlement; raw application/team identifier fields are excluded and team prefixes are normalized. */
export type IpaEntitlementValueFact = {
  readonly key: string
  /** The first 64 normalized values for review; `valuesSha256` covers the complete set when truncated. */
  readonly values: readonly string[]
  readonly valueCount?: number
  readonly valuesSha256?: string
}

export type InspectedApp = {
  /** Archive path of the app, e.g. `Payload/SideStore.app`. */
  readonly path: string
  /** The original bundle identifier. */
  readonly identifier: string
  readonly name: string
  /** `CFBundleShortVersionString`. */
  readonly version?: string
  /** The effective minimum OS: the plist value, raised to the executable's deployment target when that is higher. */
  readonly minimumOSVersion?: string
  /** `UIDeviceFamily` (1 iPhone and iPod touch, 2 iPad); Apple's default, iPhone only, when absent. */
  readonly deviceFamilies: readonly number[]
  /** The main executable's slices, as `lipo` names them (`arm64`, `arm64e`, `armv7`, …); none if unreadable. */
  readonly architectures: readonly string[]
  /** Entitlement names in the main executable whose value is not boolean false; empty for unsigned/no entitlements, undefined when unreadable. */
  readonly activeEntitlementKeys?: readonly string[]
  /** String entitlement values relevant to capability/privacy review, when the entitlements were readable. */
  readonly entitlementValues?: readonly IpaEntitlementValueFact[]
  /** Portal capabilities the main executable validly declares. */
  readonly capabilities?: readonly ProvisioningCapability[]
}

/** An extension or watch app: it needs its own App ID and profile. */
export type InspectedBundle = {
  /** Path relative to the main app (the key `ReconcileResult.provisioning` uses). */
  readonly path: string
  readonly kind: NestedBundleKind
  /** The original bundle identifier. */
  readonly identifier: string
  readonly name: string
  /** Entitlement names in this executable whose value is not boolean false; empty for unsigned/no entitlements, undefined when unreadable. */
  readonly activeEntitlementKeys?: readonly string[]
  /** String entitlement values relevant to capability/privacy review, when the entitlements were readable. */
  readonly entitlementValues?: readonly IpaEntitlementValueFact[]
  /** Portal capabilities this executable validly declares. */
  readonly capabilities?: readonly ProvisioningCapability[]
  /** The extension's `NSExtensionPointIdentifier`, when it is an app extension whose plist declares one. */
  readonly extensionPoint?: string
}

/** One collected-data entry from Apple's privacy manifest, merged by type when a malformed manifest repeats one. */
export type IpaPrivacyCollectedData = {
  readonly type: string
  /** True/false when declared; null when the manifest omits linkage, so absence is not misreported as a privacy promise. */
  readonly linked: boolean | null
  readonly tracking: boolean
  readonly purposes: readonly string[]
}

/** One required-reason API entry from Apple's privacy manifest, merged by type when a malformed manifest repeats one. */
export type IpaPrivacyAccessedApi = {
  readonly type: string
  readonly reasons: readonly string[]
}

/** The meaningful facts of the app's own privacy manifest, without carrying its arbitrary XML forward. */
export type IpaPrivacyManifestSummary = {
  /** False when the file exists but is not a readable plist dictionary. */
  readonly valid: boolean
  readonly tracking: boolean
  readonly trackingDomains: readonly string[]
  /** Flat exact collected-data types, retained for compact summaries. */
  readonly collectedDataTypes: readonly string[]
  /** Flat exact required-reason API types, retained for compact summaries. */
  readonly accessedApiTypes: readonly string[]
  readonly collectedData: readonly IpaPrivacyCollectedData[]
  readonly accessedApis: readonly IpaPrivacyAccessedApi[]
}

/** A privacy manifest inside a nested framework, extension, watch or test bundle, with its display-safe bundle path. */
export type IpaNestedPrivacyManifest = IpaPrivacyManifestSummary & {
  readonly path: string
}

/** The ways an app weakens or narrows App Transport Security. */
export type IpaTransportSecurity = {
  readonly allowsArbitraryLoads: boolean
  readonly allowsArbitraryLoadsForMedia: boolean
  readonly allowsArbitraryLoadsInWebContent: boolean
  readonly allowsLocalNetworking: boolean
  readonly exceptionDomains: readonly string[]
  /** Exception domains that explicitly permit plain insecure HTTP. */
  readonly insecureExceptionDomains: readonly string[]
}

/** One permission prompt declaration, with bounded display-safe copies of the app-provided reason text. */
export type IpaUsageDescription = {
  /** Apple's exact `NS*UsageDescription` key. */
  readonly key: string
  /** Up to four normalized reason strings (at most 500 characters each); empty when the declaration is malformed or not textual. */
  readonly explanations: readonly string[]
}

/** Permission, background, file-sharing and capability declarations found in the IPA. Keys stay Apple's exact names; plist-controlled values are bounded and display-safe. */
export type IpaCapabilityDeclarations = {
  readonly usageDescriptions: readonly IpaUsageDescription[]
  readonly backgroundModes: readonly string[]
  readonly requiredDeviceCapabilities: readonly string[]
  readonly bonjourServices: readonly string[]
  readonly externalAccessoryProtocols: readonly string[]
  /** Other apps/schemes the app declares that it may probe. */
  readonly applicationQuerySchemes: readonly string[]
  /** URL schemes the app itself handles. */
  readonly urlSchemes: readonly string[]
  readonly transportSecurity: IpaTransportSecurity
  /** Names only in this compact summary; bounded per-executable values stay on `InspectedApp`/`InspectedBundle`. */
  readonly entitlementKeys: readonly string[]
  /** Entitlement names whose value is not boolean false; false entries are present in many release binaries but grant nothing. */
  readonly activeEntitlementKeys: readonly string[]
  readonly fileSharingEnabled: boolean
  readonly openingDocumentsInPlace: boolean
  /** The app bundle's own `PrivacyInfo.xcprivacy`; absent when the IPA has none. */
  readonly privacyManifest?: IpaPrivacyManifestSummary
  /** Privacy manifests inside nested bundle directories, including frameworks and resource bundles. */
  readonly nestedPrivacyManifests: readonly IpaNestedPrivacyManifest[]
}

export type IpaInspection = {
  readonly app: InspectedApp
  /** Every provisioned nested bundle, by path. */
  readonly nested: readonly InspectedBundle[]
  /** App groups the main executable's entitlements declare. */
  readonly appGroups: readonly string[]
  /** Keychain access groups the main executable's entitlements declare. */
  readonly keychainAccessGroups: readonly string[]
  /** `ALTAppGroups` in the main app's Info.plist. */
  readonly altAppGroups: readonly string[]
  /** Permission, privacy and capability declarations of the inspected IPA. */
  readonly capabilities: IpaCapabilityDeclarations
}
