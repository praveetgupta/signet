import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { permissionPresentation } from '@ui/features/preload/home/utils/permission-presentation.ts'

type PermissionListProps = {
  keys: readonly string[]
}

/** Plain-language permission chips, with the exact plist key available for inspection. */
export const PermissionList = ({ keys }: PermissionListProps) => {
  const { t } = useTranslation()

  return (
    <ul className="flex flex-wrap gap-1.5">
      {keys.map((key) => {
        const presentation = permissionPresentation(key)
        const Icon = presentation?.icon ?? KeyRound
        const label = presentation ? t(presentation.label) : key

        return (
          <li
            key={key}
            title={key}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-secondary px-2 py-1 text-xs"
          >
            <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
            <span className="min-w-0 break-words">{label}</span>
          </li>
        )
      })}
    </ul>
  )
}
