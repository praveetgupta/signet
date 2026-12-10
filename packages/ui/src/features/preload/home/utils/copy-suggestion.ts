import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import {
  customizationOf,
  customizationProblems,
  finalBundleIdsOf
} from '@ui/features/preload/home/utils/customization.ts'

export type CopySuggestion = {
  readonly displayName?: string | undefined
  readonly bundleId?: string | undefined
}

const nestedSuffixesOf = (row: PreloadRow): readonly string[] => {
  const identity = row.plan?.identity
  if (!identity) return []

  return identity.bundles
    .slice(1)
    .flatMap((bundle) =>
      bundle.identifier.startsWith(identity.newMainBundleId)
        ? [bundle.identifier.slice(identity.newMainBundleId.length)]
        : []
    )
}

const copyIdentifier = (
  bases: readonly string[],
  suffixes: readonly string[],
  taken: ReadonlySet<string>
): string | undefined => {
  for (const base of bases) {
    for (let number = 1; number < 100; number += 1) {
      const suffix = number === 1 ? '.copy' : `.copy${number}`
      const candidate = `${base}${suffix}`
      if (customizationProblems('', candidate).bundleId) continue
      const prospective = [
        candidate,
        ...suffixes.map((nested) => `${candidate}${nested}`)
      ]
      if (!prospective.some((identifier) => taken.has(identifier)))
        return candidate
    }
  }

  return undefined
}

/**
 * Editable starting values for an intentionally copied installation: a distinct final bundle identifier when one fits,
 * and a Home Screen name in the user's language. Nothing here is applied until Save.
 */
export const copySuggestion = (
  row: PreloadRow,
  rows: readonly PreloadRow[],
  copyName: (name: string) => string
): CopySuggestion => {
  const identity = row.plan?.identity
  const inspection = row.plan?.inspection
  const team = row.plan?.team
  if (!identity || !inspection || !team) return {}

  const originalDefault = `${inspection.app.identifier}.${team.id}`
  const currentBase = identity.newMainBundleId.replace(/(?:\.copy\d*)+$/, '')
  const bases = [...new Set([currentBase, originalDefault])]
  const taken = new Set(rows.flatMap((entry) => finalBundleIdsOf(entry)))
  const bundleId = copyIdentifier(bases, nestedSuffixesOf(row), taken)
  const originalName =
    customizationOf(row.item.source)?.displayName ?? inspection.app.name
  const displayName = copyName(originalName)

  return {
    ...(customizationProblems(displayName, '').displayName
      ? {}
      : { displayName }),
    ...(bundleId ? { bundleId } : {})
  }
}
