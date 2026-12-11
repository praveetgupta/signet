import type { PreloadRow } from '@ui/features/preload/home/types.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'
import type { RunApp } from '@ui/state/active-run/types.ts'

/** A mutable direct link is pinned to the bytes the plan inspected, so the run installs the app the user approved. */
const sourceOf = (
  row: PreloadRow,
  source: NonNullable<PreloadRow['item']['source']>
) => {
  if (
    source.kind === 'url' &&
    !source.sha256 &&
    row.plan?.downloadSha256 !== undefined
  )
    return { ...source, sha256: row.plan.downloadSha256 }

  return source
}

/** The ready apps of the list, as the run shows them: their name and version as read, and where they are. */
export const runAppsOf = (rows: readonly PreloadRow[]): RunApp[] =>
  rows.flatMap((row) =>
    row.status === 'ready' && row.item.source
      ? [
          {
            name:
              customizationOf(row.item.source)?.displayName ??
              row.plan?.inspection.app.name ??
              row.item.label,
            version: row.plan?.inspection.app.version,
            source: sourceOf(row, row.item.source),
            iconUrl: row.item.iconUrl,
            tint: row.item.tint,
            save: row.item.save === true
          }
        ]
      : []
  )
