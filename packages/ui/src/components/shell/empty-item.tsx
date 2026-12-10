import { Dropdown } from '@heroui/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/** The device menu while its first answer is loading, or with no device connected and how to connect one. */
export const EmptyItem = ({ isChecking = false }) => {
  const { t } = useTranslation()
  const id = useId()
  const title = isChecking ? t('topBar.checking') : t('devices.empty.title')

  return (
    <Dropdown.Item id={id} isDisabled textValue={title}>
      <div className="flex min-w-0 flex-col">
        <span>{title}</span>
        {isChecking ? null : (
          <span className="whitespace-normal text-muted text-xs">
            {t('topBar.noDevicesHint')}
          </span>
        )}
      </div>
    </Dropdown.Item>
  )
}
