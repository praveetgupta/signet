import { Button } from '@heroui/react'
import { ExternalLink } from 'lucide-react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import type { aboutLinks } from '@ui/features/settings/constants.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'

type AboutLinkButtonProps = {
  link: (typeof aboutLinks)[number]
}

/** One public Signet document opened in the user's browser. */
export const AboutLinkButton = ({ link }: AboutLinkButtonProps) => {
  const { t } = useTranslation()
  const { links } = useUiServices()
  const onPress = useCallback(() => links.open(link.url), [links, link.url])

  return (
    <Button size="sm" variant="ghost" onPress={onPress}>
      {t(`settings.about.links.${link.id}`)}
      <ExternalLink aria-hidden="true" className="size-3.5" />
    </Button>
  )
}
