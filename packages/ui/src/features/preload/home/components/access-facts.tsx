import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CapabilitiesDialog } from '@ui/features/preload/home/components/capabilities-dialog.tsx'
import type { CapabilityFacts } from '@ui/features/preload/home/utils/capability-facts.ts'

type AccessFactsProps = {
  name: string
  capabilities: CapabilityFacts
}

/** The row chip which opens an inspected app's declared-access facts. */
export const AccessFacts = ({ name, capabilities }: AccessFactsProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const onOpen = () => setOpen(true)
  const onClose = () => setOpen(false)

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('preload.access.title', { name })}
        onClick={onOpen}
        className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2 py-0.5 text-muted text-xs hover:bg-surface-tertiary hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
      >
        <ShieldCheck aria-hidden="true" className="size-3" />
        {t('preload.access.button')}
      </button>
      {open ? (
        <CapabilitiesDialog
          name={name}
          capabilities={capabilities}
          onClose={onClose}
        />
      ) : null}
    </>
  )
}
