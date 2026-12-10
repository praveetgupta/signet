import { Dropdown } from '@heroui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/** The Apple ID menu while its first answer is loading, or with nothing saved yet. */
export const NoAccounts = ({ isChecking = false }) => {
  const { t } = useTranslation()
  const id = useId()
  const text = isChecking ? t('topBar.checking') : t('topBar.noAccounts')

  return (
    <Dropdown.Item id={id} isDisabled textValue={text}>
      <span className="text-muted text-sm">{text}</span>
    </Dropdown.Item>
  )
}
