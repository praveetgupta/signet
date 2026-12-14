import type {
  AppId,
  AppIdPlan,
  AppIdV1Capability,
  CapabilityRequest,
  DevelopmentCertificate,
  DevicePlatform,
  Team
} from '@apple/domain/types.ts'

/** A certificate Signet created, with the private key that only exists on this computer. */
export type CertificateIdentity = {
  readonly certificate: DevelopmentCertificate
  /** PKCS#8 DER. */
  readonly privateKey: Uint8Array
}

export type EnsureCertificateOptions = {
  /** Name Apple shows for the certificate's machine (identifies Signet in the revoke picker). */
  readonly machineName: string
  /** A certificate (and key) saved from an earlier run: reused while Apple still lists it. */
  readonly stored?: CertificateIdentity
}

export type BundleRequest = {
  /** Bundle identifier after sideload renaming, e.g. `com.SideStore.SideStore.ABCDE12345`. */
  readonly identifier: string
  readonly name: string
  /** The original executable actively declares `com.apple.developer.kernel.increased-memory-limit`. */
  readonly increasedMemoryLimit?: boolean
  /** The original executable actively declares `com.apple.developer.kernel.increased-debugging-memory-limit`. */
  readonly increasedDebuggingMemoryLimit?: boolean
  /** Portal capabilities the original executable validly declares; paid-team-only requests are skipped for free teams. */
  readonly capabilities?: readonly CapabilityRequest[]
}

/** Reads existing v1 capability state for one App ID; `undefined` means Apple could not be read and callers use legacy state only. */
export type V1CapabilityLookup = (
  appId: AppId
) => Promise<readonly AppIdV1Capability[] | undefined>

export type ProvisionRequest = {
  readonly team: Team
  readonly device: {
    readonly udid: string
    readonly name: string
    /** `tvos` for an Apple TV: registered and provisioned under `tvos/`. iPhone, iPad and Vision Pro by default. */
    readonly platform?: DevicePlatform
  }
  /** Main app first, then its extensions. */
  readonly bundles: readonly BundleRequest[]
  /** App group to register and assign to every bundle (e.g. `group.com.SideStore.SideStore.ABCDE12345`). */
  readonly appGroup?: string
  /** Create the App IDs even though Apple's count says none are left, when that count was negative. */
  readonly tryAnyway?: boolean
  /** Called after each request to Apple, with what it was part of and how many of all are done. */
  readonly onProgress?: (progress: ProvisionProgress) => void
}

/** What provisioning is doing: checking the team, making App IDs, adding the app group, or getting profiles. */
export type ProvisionTask = 'team' | 'app-ids' | 'app-group' | 'profiles'

export type ProvisionProgress = {
  readonly task: ProvisionTask
  /** Within the task: requests done, and how many it makes. */
  readonly done: number
  readonly total: number
  /** Across the whole provisioning: 0–1. */
  readonly fraction: number
}

export type ProvisionResult = {
  readonly appIds: ReadonlyMap<string, AppId>
  /** Raw `.mobileprovision` bytes per bundle identifier, for the signer. */
  readonly profiles: ReadonlyMap<string, Uint8Array>
  readonly plan: AppIdPlan
}
