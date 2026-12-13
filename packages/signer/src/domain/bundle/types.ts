import type { PlistDict, PlistValue } from '@signet/kernel'

export type BundleKind = 'app' | 'appex' | 'framework' | 'watch-app' | 'xctest'

export type CodeBundle = {
  /** Path of the bundle directory relative to the main app ("" for the main app). */
  readonly path: string
  readonly kind: BundleKind
  readonly infoPlist: PlistDict
  readonly identifier: string
  /** Path of the executable relative to the main app. */
  readonly executable: string
  /** Nesting depth (0 = main app). */
  readonly depth: number
}

export type LooseBinary = {
  /** Path relative to the main app. */
  readonly path: string
  /** The innermost bundle containing it. */
  readonly bundle: string
}

export type IdentityRewrite = {
  readonly oldMainId: string
  readonly newMainId: string
  /** Old app group → new app group (e.g. `group.com.x` → `group.com.x.TEAMID`). */
  readonly appGroups: ReadonlyMap<string, string>
}

export type ValueUpdate = (
  value: PlistValue | undefined
) => PlistValue | undefined

/** File bytes outside memory: still inside the source archive, or spooled to host storage after signing. */
export type ArchiveFileData = {
  readonly kind: 'archive-file'
  readonly byteLength: number
  readonly sha1?: Uint8Array
  readonly sha256?: Uint8Array
  /** Whether the first bytes identify a Mach-O; signable executables are materialized one at a time. */
  readonly machO: boolean
  /** A fresh stream of the entry. */
  open(): ReadableStream<Uint8Array>
  /** Release host storage once the output archive has consumed the entry. */
  release?(): Promise<void>
}

export type FileData = Uint8Array | ArchiveFileData

/**
 * View of an app bundle: files and symlinks keyed by '/'-separated paths relative to the `.app` root.
 * Large resources can stay archive-backed instead of resident. Directories are implicit. Unix modes are
 * kept (executable bits matter on iOS).
 */
export type TreeEntry =
  | { readonly kind: 'file'; readonly data: FileData; readonly mode: number }
  | { readonly kind: 'symlink'; readonly target: string; readonly mode: number }

export type BundleTree = Map<string, TreeEntry>
