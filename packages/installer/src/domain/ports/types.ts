import type { FileSource } from '@signet/kernel'
import type { BundleAdditions, CodeBundle, IpaInspection } from '@signet/signer'

/** Everything needed to sign one IPA for sideloading. */
export type SignRequest = {
  readonly teamId: string
  /** DER leaf certificate. */
  readonly certificate: Uint8Array
  /** PKCS#8 DER private key. */
  readonly privateKey: Uint8Array
  readonly newMainBundleId: string
  /** Raw provisioning profiles keyed by the new bundle ID they provision. */
  readonly profiles: ReadonlyMap<string, Uint8Array>
  readonly appGroups: ReadonlyMap<string, string>
  readonly deviceUdid: string
  /** Remove optional app extensions before signing. */
  readonly stripExtensions?: boolean
  readonly additions?: BundleAdditions
  /** Deflate level of the signed IPA, 0–9 (default 0: stored, fastest to write). */
  readonly compressionLevel?: number
  /** 0–1. */
  readonly onProgress?: (fraction: number) => void
  readonly signal?: AbortSignal
}

/**
 * The signer as the flows use it. The default is `@signet/signer`; tests swap in a fake so flows run without
 * real certificates.
 */
export type IpaSigner = {
  inspect(file: FileSource, signal?: AbortSignal): Promise<IpaInspection>
  /** Every code bundle with its original identifier (to tell whether SideStore would get the certificate). */
  bundles(
    file: FileSource,
    signal?: AbortSignal
  ): Promise<readonly CodeBundle[]>
  /** The signed IPA as a stream; consume it once. */
  sign(
    file: FileSource,
    request: SignRequest
  ): Promise<ReadableStream<Uint8Array>>
}

/** A direct .ipa URL the host can download for the installer. */
export type DirectDownloadRequest = {
  readonly url: string
  readonly sha256?: string | undefined
}

export type DirectDownloadProgress = {
  readonly received: number
  readonly total?: number | undefined
}

export type DirectDownloadOptions = {
  readonly signal?: AbortSignal | undefined
  readonly onProgress?: ((progress: DirectDownloadProgress) => void) | undefined
}

export type DirectDownloadResult = {
  readonly file: FileSource
  /** Lowercase SHA-256 of the exact bytes returned, whether the caller supplied one or not. */
  readonly sha256: string
  /** No network bytes were needed for this answer (a verified completed entry, or one completed before interruption). */
  readonly cached: boolean
}

/** Host-mediated HTTPS download of a user-supplied direct link, with resumable cache bytes hidden until verified. */
export type DirectDownloads = {
  download(
    request: DirectDownloadRequest,
    options?: DirectDownloadOptions
  ): Promise<DirectDownloadResult>
}
