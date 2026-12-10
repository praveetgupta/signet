import { useTranslation } from 'react-i18next'

import { PreloadRow } from '@ui/features/preload/home/components/preload-row.tsx'
import type { PreloadRow as Row } from '@ui/features/preload/home/types.ts'
import type { CopySuggestion } from '@ui/features/preload/home/utils/copy-suggestion.ts'
import type { InstallCustomization } from '@ui/services/engine/types.ts'

type PreloadListProps = {
  rows: readonly Row[]
  onRemove: (id: string) => void
  onSave: (id: string, save: boolean) => void
  onCustomize: (id: string, customize: InstallCustomization | undefined) => void
  onDuplicate: (id: string) => void
  customizingId: string | undefined
  copyId: string | undefined
  copyDraft: CopySuggestion | undefined
  onOpenCustomize: (id: string) => void
  onCloseCustomize: (id: string, saved: boolean) => void
}

/** The apps to install, in the order they were added. */
export const PreloadList = ({
  rows,
  onRemove,
  onSave,
  onCustomize,
  onDuplicate,
  customizingId,
  copyId,
  copyDraft,
  onOpenCustomize,
  onCloseCustomize
}: PreloadListProps) => {
  const { t } = useTranslation()

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{t('preload.list.title')}</h2>
        {rows.length > 0 ? (
          <span className="text-muted text-sm">
            {t('preload.list.count', { count: rows.length })}
          </span>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border border-dashed p-6 text-center text-muted text-sm">
          {t('preload.list.empty')}
        </p>
      ) : (
        <ul
          aria-label={t('preload.list.title')}
          className="flex flex-col gap-2"
        >
          {rows.map((row) => (
            <PreloadRow
              key={row.item.id}
              row={row}
              rows={rows}
              onRemove={onRemove}
              onSave={onSave}
              onCustomize={onCustomize}
              onDuplicate={onDuplicate}
              customizingId={customizingId}
              copyId={copyId}
              copyDraft={copyDraft}
              onOpenCustomize={onOpenCustomize}
              onCloseCustomize={onCloseCustomize}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
