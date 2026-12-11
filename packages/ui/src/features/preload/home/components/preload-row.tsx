import { Button } from '@heroui/react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AppIcon } from '@ui/components/app-icon.tsx'
import { CustomizeDialog } from '@ui/features/preload/home/components/customize-dialog.tsx'
import { RowChips } from '@ui/features/preload/home/components/row-chips.tsx'
import { RowProblem } from '@ui/features/preload/home/components/row-problem.tsx'
import { SaveIpaCheckbox } from '@ui/features/preload/home/components/save-ipa-checkbox.tsx'
import type { PreloadRow as Row } from '@ui/features/preload/home/types.ts'
import type { CopySuggestion } from '@ui/features/preload/home/utils/copy-suggestion.ts'
import { customizationOf } from '@ui/features/preload/home/utils/customization.ts'
import { sourceLine } from '@ui/features/preload/home/utils/source-line.ts'
import { useAppIcon } from '@ui/hooks/queries/use-app-icon.ts'
import { useFormat } from '@ui/hooks/use-format.ts'
import type { InstallCustomization } from '@ui/services/engine/types.ts'

type PreloadRowProps = {
  row: Row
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

/** An app in the list: its name and version once read, where it comes from, its facts or why it can't install. */
export const PreloadRow = ({
  row,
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
}: PreloadRowProps) => {
  const { t } = useTranslation()
  const { fileSize } = useFormat()
  const { item, plan, problem, status } = row
  const customized = customizationOf(item.source)
  const name =
    customized?.displayName ?? plan?.inspection.app.name ?? item.label
  const version = plan?.inspection.app.version
  const from = sourceLine(
    item,
    {
      catalog: (channel) =>
        t('preload.row.fromCatalog', {
          channel: t(
            channel === 'nightly'
              ? 'install.channel.nightly'
              : 'install.channel.stable'
          )
        }),
      source: (name) => t('preload.row.fromSource', { name })
    },
    fileSize
  )
  const isCustomizeOpen = customizingId === item.id
  const onPress = () => onRemove(item.id)
  const onCustomizePress = () => onOpenCustomize(item.id)
  const onCustomizeClose = (saved: boolean) => onCloseCustomize(item.id, saved)
  const onDuplicatePress = () => onDuplicate(item.id)
  const onSaveChange = (save: boolean) => onSave(item.id, save)
  const icon = useAppIcon(item.iconUrl).data

  return (
    <>
      <li
        className={`grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border bg-surface px-3 py-2.5 ${problem ? 'border-danger/40' : 'border-border'}`}
      >
        <AppIcon image={icon} name={name} tint={item.tint} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-2 font-semibold">
            {name}
            {version && !problem ? (
              <span className="font-normal text-muted text-sm">{version}</span>
            ) : null}
          </p>
          <p
            className="break-all text-muted text-xs"
            title={item.source?.kind === 'url' ? item.source.url : undefined}
          >
            {from}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {item.source && !item.refused && status === 'ready' ? (
            <Button
              size="sm"
              variant="tertiary"
              aria-label={t('preload.duplicate.title', { name })}
              onPress={onDuplicatePress}
            >
              {t('preload.duplicate.button')}
            </Button>
          ) : null}
          {item.source && !item.refused ? (
            <Button
              size="sm"
              variant="tertiary"
              aria-label={t('preload.customize.title', { name })}
              onPress={onCustomizePress}
            >
              {t('preload.customize.button')}
            </Button>
          ) : null}
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={t('preload.row.remove', { name })}
            onPress={onPress}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-1.5">
          <RowChips row={row} />
        </div>
        {item.source && !item.refused ? (
          <div className="col-span-2 col-start-2">
            <SaveIpaCheckbox
              name={name}
              isSelected={item.save === true}
              onChange={onSaveChange}
            />
          </div>
        ) : null}
        {problem ? <RowProblem problem={problem} /> : null}
      </li>
      {isCustomizeOpen ? (
        <CustomizeDialog
          row={row}
          rows={rows}
          onCustomize={onCustomize}
          onClose={onCustomizeClose}
          copyMode={copyId === item.id}
          suggestion={copyId === item.id ? copyDraft : undefined}
        />
      ) : null}
    </>
  )
}
