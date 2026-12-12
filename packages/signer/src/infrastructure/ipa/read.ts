import {
  type Entry,
  type FileEntry,
  Uint8ArrayWriter,
  ZipReader
} from '@zip.js/zip.js'

import {
  DEFAULT_FILE_MODE,
  EXECUTABLE_MODE,
  IPA_PAYLOAD_DIR,
  PERMISSION_BITS,
  S_IFLNK,
  S_IFMT,
  SYMLINK_MODE
} from '@signer/domain/bundle/layout.ts'
import type { BundleTree, TreeEntry } from '@signer/domain/bundle/types.ts'
import { DEFAULT_SIGNER_LIMITS } from '@signer/domain/config.ts'
import type { ArchiveLimits } from '@signer/domain/types.ts'
import {
  DEFAULT_DROPPED_MEMBERS,
  type Ipa
} from '@signer/infrastructure/ipa/ipa.ts'
import {
  assertSafePath,
  ensureConfigured,
  FileSourceReader,
  invalidArchive,
  zipError
} from '@signer/infrastructure/ipa/zip.ts'
import type { FileSource, Logger } from '@signet/kernel'
import { bytesFileSource, utf8Decode } from '@signet/kernel'

export type ReadIpaOptions = {
  readonly logger: Logger
  readonly signal?: AbortSignal
  readonly limits?: ArchiveLimits
  /** Members to skip (default: DEFAULT_DROPPED_MEMBERS). */
  readonly droppedMembers?: readonly RegExp[]
}

/** Checks every name for path escapes and returns the single `Payload/<name>.app`, when one exists. */
const findAppName = (entries: readonly Entry[]): string | undefined => {
  const appPattern = new RegExp(`^${IPA_PAYLOAD_DIR}/([^/]+\\.app)(?:/|$)`)
  const appNames = new Set<string>()
  for (const entry of entries) {
    assertSafePath(entry.filename)
    const match = appPattern.exec(entry.filename)
    if (match?.[1]) appNames.add(match[1])
  }
  if (appNames.size > 1) {
    throw invalidArchive('more than one app in Payload/', {
      apps: [...appNames]
    })
  }
  return [...appNames][0]
}

/** A file or symlink, keeping Unix permission bits (executables matter on iOS). */
const toTreeEntry = (entry: FileEntry, data: Uint8Array): TreeEntry => {
  const unixMode =
    entry.unixMode ?? (entry.executable ? EXECUTABLE_MODE : DEFAULT_FILE_MODE)
  const isSymlink = entry.symlink || (unixMode & S_IFMT) === S_IFLNK

  return isSymlink
    ? { kind: 'symlink', target: utf8Decode(data), mode: SYMLINK_MODE }
    : { kind: 'file', data, mode: unixMode & PERMISSION_BITS }
}

const readEntryData = (entry: FileEntry): Promise<Uint8Array> =>
  entry.getData(new Uint8ArrayWriter()).catch((error: unknown) => {
    throw zipError(error, entry.filename)
  })

/** Xcode exports sometimes zip a folder containing the one `.ipa` beside dSYMs and build results. */
const wrappedIpaEntry = (entries: readonly Entry[]): FileEntry | undefined => {
  const matches = entries.filter(
    (entry): entry is FileEntry =>
      !entry.directory && entry.filename.toLowerCase().endsWith('.ipa')
  )

  return matches.length === 1 ? matches[0] : undefined
}

const readWrappedIpa = async (
  entries: readonly Entry[],
  options: ReadIpaOptions,
  limits: ArchiveLimits
): Promise<Ipa | undefined> => {
  const wrapped = wrappedIpaEntry(entries)
  if (!wrapped) return undefined
  if (wrapped.encrypted) {
    throw invalidArchive('encrypted archive entries are not supported', {
      entry: wrapped.filename
    })
  }
  if (wrapped.uncompressedSize > limits.maxUncompressedBytes) {
    throw invalidArchive('wrapped ipa is beyond the size limit', {
      size: wrapped.uncompressedSize
    })
  }
  const bytes = await readEntryData(wrapped)
  options.logger.info('ipa read from a wrapping archive', {
    entry: wrapped.filename,
    bytes: bytes.byteLength
  })

  return readIpaArchive(
    bytesFileSource(wrapped.filename.split('/').at(-1) ?? 'app.ipa', bytes),
    options,
    false
  )
}

const readContents = async (
  entries: readonly Entry[],
  appName: string,
  options: ReadIpaOptions,
  limits: ArchiveLimits,
  dropped: readonly RegExp[]
) => {
  const appPrefix = `${IPA_PAYLOAD_DIR}/${appName}/`
  const app: BundleTree = new Map()
  const extras: BundleTree = new Map()
  let total = 0
  let ignored = 0
  for (const entry of entries) {
    options.signal?.throwIfAborted()
    if (entry.directory) continue
    if (dropped.some((pattern) => pattern.test(entry.filename))) {
      ignored++
      continue
    }
    if (entry.encrypted) {
      throw invalidArchive('encrypted archive entries are not supported', {
        entry: entry.filename
      })
    }
    total += entry.uncompressedSize
    if (total > limits.maxUncompressedBytes)
      throw invalidArchive('archive expands beyond the size limit', { total })

    const value = toTreeEntry(entry, await readEntryData(entry))
    if (entry.filename.startsWith(appPrefix))
      app.set(entry.filename.slice(appPrefix.length), value)
    else extras.set(entry.filename, value)
  }

  return { app, extras, total, ignored }
}

const readIpaArchive = async (
  source: FileSource,
  options: ReadIpaOptions,
  allowWrapped: boolean
): Promise<Ipa> => {
  ensureConfigured()
  const limits = options.limits ?? DEFAULT_SIGNER_LIMITS.ipa
  const dropped = options.droppedMembers ?? DEFAULT_DROPPED_MEMBERS
  const started = Date.now()
  const reader = new ZipReader(new FileSourceReader(source))
  try {
    const entries = await reader.getEntries().catch((error: unknown) => {
      throw zipError(error)
    })
    if (entries.length > limits.maxEntries) {
      throw invalidArchive('archive has too many entries', {
        entries: entries.length
      })
    }
    const appName = findAppName(entries)
    if (!appName) {
      const wrapped = allowWrapped
        ? await readWrappedIpa(entries, options, limits)
        : undefined
      if (wrapped) return wrapped
      throw invalidArchive('no Payload/*.app in archive')
    }
    const contents = await readContents(
      entries,
      appName,
      options,
      limits,
      dropped
    )

    options.logger.debug('ipa read', {
      appName,
      appEntries: contents.app.size,
      extras: contents.extras.size,
      ignored: contents.ignored,
      bytes: contents.total,
      ms: Date.now() - started
    })
    return { appName, app: contents.app, extras: contents.extras }
  } finally {
    await reader.close()
  }
}

/** Reads an .ipa: exactly one `Payload/<name>.app`, modes and symlinks preserved. */
export const readIpa = (
  source: FileSource,
  options: ReadIpaOptions
): Promise<Ipa> => readIpaArchive(source, options, true)
