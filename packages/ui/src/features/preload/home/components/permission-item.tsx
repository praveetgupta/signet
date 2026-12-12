import { ChevronDown, KeyRound } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'
import { permissionPresentation } from '@ui/features/preload/home/utils/permission-presentation.ts'

type PermissionItemProps = {
  permission: CapabilityFacts['usageDescriptions'][number]
}

/** One expandable permission chip: plain language first, exact key and app-written reasons on demand. */
export const PermissionItem = ({ permission }: PermissionItemProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const presentation = permissionPresentation(permission.key)
  const Icon = presentation?.icon ?? KeyRound
  const label = presentation ? t(presentation.label) : permission.key
  const onPress = () => setOpen((current) => !current)

  return (
    <li className={open ? 'w-full min-w-0' : 'max-w-full'}>
      <div
        className={
          open
            ? 'rounded-2xl bg-surface-secondary'
            : 'rounded-full bg-surface-secondary'
        }
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={onPress}
          className={
            open
              ? 'flex w-full items-center gap-1.5 px-2 py-1 text-left text-xs hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus'
              : 'inline-flex max-w-full items-center gap-1.5 px-2 py-1 text-left text-xs hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus'
          }
        >
          <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
          <span className="min-w-0 break-words">{label}</span>
          <ChevronDown
            aria-hidden="true"
            className={
              open
                ? 'size-3 shrink-0 rotate-180 transition-transform'
                : 'size-3 shrink-0 transition-transform'
            }
          />
        </button>
        {open ? (
          <div id={detailsId} className="flex min-w-0 flex-col gap-2 px-3 pb-3">
            <code className="w-fit max-w-full break-all rounded-md bg-surface px-1.5 py-0.5 font-mono text-muted text-xs">
              {permission.key}
            </code>
            {permission.explanations.map((explanation) => (
              <p
                key={explanation}
                className="break-words border-divider border-l-2 pl-2 text-muted text-xs leading-5"
              >
                {explanation}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </li>
  )
}
