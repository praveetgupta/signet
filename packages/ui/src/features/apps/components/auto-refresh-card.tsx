import { Label, ListBox, Select, Switch } from '@heroui/react'
import { type Key, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AUTOMATIC_REFRESH_SECTION_ID } from '@ui/features/apps/constants.ts'
import { useAutoRefreshSettings } from '@ui/hooks/use-auto-refresh-settings.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import type { LoginAtLoginState } from '@ui/services/system/types.ts'
import { AUTO_REFRESH_DAYS } from '@ui/state/auto-refresh/constants.ts'

/** Refresh apps automatically (on by default), how many days before they expire, and desktop background behavior. */
export const AutoRefreshCard = () => {
  const { t } = useTranslation()
  const { settings, set } = useAutoRefreshSettings()
  const { backgroundMode, system, logger } = useUiServices()
  const canRunInBackground = backgroundMode !== undefined && system !== 'linux'
  const canOpenAtLogin =
    canRunInBackground &&
    backgroundMode?.loginState !== undefined &&
    backgroundMode.setLoginEnabled !== undefined
  const [isBackgroundOn, setIsBackgroundOn] = useState<boolean>()
  const [isSavingBackground, setIsSavingBackground] = useState(false)
  const [loginState, setLoginState] = useState<LoginAtLoginState>()
  const [isSavingLogin, setIsSavingLogin] = useState(false)
  const onToggle = (isOn: boolean) => set({ isOn })
  const onDays = (key: Key | null) => set({ daysBefore: Number(key) })

  useEffect(() => {
    if (!canRunInBackground || !backgroundMode) return
    let active = true
    backgroundMode
      .isEnabled()
      .then((enabled) => {
        if (active) setIsBackgroundOn(enabled)
      })
      .catch((error: unknown) => {
        if (active) setIsBackgroundOn(false)
        logger.warn('could not read the background-mode preference', { error })
      })

    return () => {
      active = false
    }
  }, [backgroundMode, canRunInBackground, logger])

  useEffect(() => {
    if (!canOpenAtLogin || !backgroundMode?.loginState) return
    let active = true
    backgroundMode
      .loginState()
      .then((state) => {
        if (active) setLoginState(state)
      })
      .catch((error: unknown) => {
        if (active) setLoginState('unavailable')
        logger.warn('could not read the login-item state', { error })
      })

    return () => {
      active = false
    }
  }, [backgroundMode, canOpenAtLogin, logger])

  const onBackgroundToggle = (isOn: boolean) => {
    if (!backgroundMode) return
    const previous = isBackgroundOn === true
    setIsBackgroundOn(isOn)
    setIsSavingBackground(true)
    backgroundMode
      .setEnabled(isOn)
      .catch((error: unknown) => {
        setIsBackgroundOn(previous)
        logger.warn('could not save the background-mode preference', { error })
      })
      .finally(() => setIsSavingBackground(false))
  }

  const onLoginToggle = (isOn: boolean) => {
    if (!backgroundMode?.setLoginEnabled) return
    const previous = loginState ?? 'off'
    setLoginState(isOn ? 'on' : 'off')
    setIsSavingLogin(true)
    backgroundMode
      .setLoginEnabled(isOn)
      .then(setLoginState)
      .catch((error: unknown) => {
        setLoginState(previous)
        logger.warn('could not save the login-item preference', { error })
      })
      .finally(() => setIsSavingLogin(false))
  }

  return (
    <section
      id={AUTOMATIC_REFRESH_SECTION_ID}
      className="flex scroll-mt-4 flex-col gap-3 rounded-xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <h2 className="font-semibold">{t('apps.auto.title')}</h2>
          <p className="text-muted text-sm">{t('apps.auto.body')}</p>
        </div>
        <Switch size="sm" isSelected={settings.isOn} onChange={onToggle}>
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Label className="text-sm">{t('apps.auto.toggle')}</Label>
          </Switch.Content>
        </Switch>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-muted text-sm">{t('apps.auto.when')}</span>
        <Select
          aria-label={t('apps.auto.when')}
          value={String(settings.daysBefore)}
          onChange={onDays}
          isDisabled={!settings.isOn}
          className="w-44"
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {AUTO_REFRESH_DAYS.map((days) => (
                <ListBox.Item
                  key={days}
                  id={String(days)}
                  textValue={t('apps.auto.days', { count: days })}
                >
                  {t('apps.auto.days', { count: days })}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      {canRunInBackground ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-3">
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
            <h3 className="text-sm font-medium">{t('apps.auto.background')}</h3>
            <p className="text-muted text-sm">
              {t('apps.auto.backgroundBody')}
            </p>
          </div>
          <Switch
            size="sm"
            isSelected={isBackgroundOn === true}
            isDisabled={isBackgroundOn === undefined || isSavingBackground}
            onChange={onBackgroundToggle}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <Label className="text-sm">
                {t('apps.auto.backgroundToggle')}
              </Label>
            </Switch.Content>
          </Switch>
        </div>
      ) : null}
      {canOpenAtLogin ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-3">
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
            <h3 className="text-sm font-medium">{t('apps.auto.login')}</h3>
            <p className="text-muted text-sm">{t('apps.auto.loginBody')}</p>
            {loginState === 'approval-needed' ? (
              <p className="text-warning-soft-foreground text-xs" role="status">
                {t('apps.auto.loginApproval')}
              </p>
            ) : null}
            {loginState === 'unavailable' ? (
              <p className="text-warning-soft-foreground text-xs" role="status">
                {system === 'mac'
                  ? t('apps.auto.loginUnavailableMac')
                  : t('apps.auto.loginUnavailable')}
              </p>
            ) : null}
          </div>
          <Switch
            size="sm"
            isSelected={loginState === 'on'}
            isDisabled={
              loginState === undefined ||
              loginState === 'unavailable' ||
              isSavingLogin
            }
            onChange={onLoginToggle}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <Label className="text-sm">{t('apps.auto.loginToggle')}</Label>
            </Switch.Content>
          </Switch>
        </div>
      ) : null}
    </section>
  )
}
