import { Button } from '@heroui/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useUiServices } from '@ui/hooks/use-ui-services.ts'

type CopyUdidButtonProps = {
  udid: string
}

/** Copies the full UDID deliberately while the card shows only its masked form. */
export const CopyUdidButton = ({ udid }: CopyUdidButtonProps) => {
  const { t } = useTranslation()
  const { clipboard } = useUiServices()
  const [isCopied, setCopied] = useState(false)
  const onCopy = () => {
    void clipboard.writeText(udid).then(() => setCopied(true))
  }

  return (
    <Button size="sm" variant="tertiary" onPress={onCopy}>
      {t(isCopied ? 'guide.copied' : 'guide.copy')}
    </Button>
  )
}
