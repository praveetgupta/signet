import type { BrowseEntry } from '@ui/features/preload/home/types.ts'

const parts = (version: string): readonly number[] =>
  version.split('.').map((part) => Number.parseInt(part, 10) || 0)

/** Numeric dotted-version comparison: missing parts count as zero, so 17.4 is 17.4.0. */
export const isVersionBelow = (version: string, minimum: string): boolean => {
  const actual = parts(version)
  const needed = parts(minimum)
  const length = Math.max(actual.length, needed.length)
  for (let index = 0; index < length; index++) {
    const diff = (actual[index] ?? 0) - (needed[index] ?? 0)
    if (diff !== 0) return diff < 0
  }
  return false
}

/** The minimum iOS of the version Browse apps adds by default (catalog metadata, or a source's first version). */
export const minimumOsOf = (entry: BrowseEntry): string | undefined =>
  entry.catalogApp?.minimumIos ?? entry.sourceApp?.versions[0]?.minOsVersion

/** The requirement the connected device does not meet, when both versions are known. */
export const unmetMinimumOs = (
  minimum: string | undefined,
  iosVersion: string | undefined
): string | undefined =>
  minimum && iosVersion && isVersionBelow(iosVersion, minimum)
    ? minimum
    : undefined
