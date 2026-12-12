import { Button } from '@heroui/react'
import { Link2, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

type DropZoneProps = {
  isOver: boolean
  isChoosing: boolean
  onChoose: () => void
  onLink: () => void
}

/** Where to drop app archives (anywhere on the window works; this lights up), or choose them, or add a link. */
export const DropZone = ({
  isOver,
  isChoosing,
  onChoose,
  onLink
}: DropZoneProps) => {
  const { t } = useTranslation()

  return (
    <div
      className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-center transition-colors lg:flex-row lg:justify-between lg:text-left ${isOver ? 'border-accent bg-accent-soft' : 'border-border bg-surface'}`}
    >
      <div className="flex min-w-0 items-center justify-center gap-2 lg:justify-start">
        <Upload aria-hidden="true" className="size-5 shrink-0 text-muted" />
        <p className="min-w-0 font-semibold">{t('preload.add.drop')}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
        <span className="text-muted text-sm">{t('preload.add.or')}</span>
        <Button
          size="sm"
          variant="secondary"
          isPending={isChoosing}
          onPress={onChoose}
        >
          {t('preload.add.choose')}
        </Button>
        <Button size="sm" variant="secondary" onPress={onLink}>
          <Link2 aria-hidden="true" className="size-4" />
          {t('preload.add.link')}
        </Button>
      </div>
    </div>
  )
}
