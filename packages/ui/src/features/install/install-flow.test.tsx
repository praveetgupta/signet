// The Install page end to end: the whole app over the rpc memory transport, with the fake Engine playing a
// scenario.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { t } from '@ui/__tests__/test-i18n.ts'
import {
  renderApp,
  type TestServicesOptions
} from '@ui/__tests__/test-services.tsx'
import { APPLE_DEVICES_STORE_URL } from '@ui/constants.ts'
import type { TranslationKey } from '@ui/i18n/setup/types.ts'
import { STUDIO_TEAM } from '@ui/services/engine/fake/fake-data.ts'
import { createFakeDeviceFeed } from '@ui/services/engine/fake/fake-devices.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import type { FakeScenarioId } from '@ui/services/engine/fake/types.ts'

const APP = 'SideStore'

const installButton = () =>
  screen.findByRole('button', { name: t('install.home.install', { app: APP }) })

const startInstall = async (
  scenario?: FakeScenarioId,
  options: Omit<TestServicesOptions, 'scenario'> = {}
) => {
  const user = userEvent.setup()
  const rendered = await renderApp('/install', {
    ...options,
    ...(scenario ? { scenario } : {})
  })
  const button = await installButton()
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
  await user.click(button)
  return { user, ...rendered }
}

const findDialog = (titleKey: TranslationKey) =>
  screen.findByRole('dialog', { name: t(titleKey) })

const completedTitle = () =>
  screen.findByRole('heading', {
    level: 1,
    name: t('install.run.title.completed', { app: APP })
  })

const sidebarLink = (labelKey: 'nav.install' | 'nav.logs') =>
  within(screen.getByRole('navigation')).getByRole('link', {
    name: new RegExp(t(labelKey))
  })

describe('the install home', () => {
  it('shows what this install uses, from the Engine’s plan', async () => {
    await renderApp('/install')
    expect(
      await screen.findByText(
        t('install.plan.appIdsValue', { created: 2, reused: 0, left: 8 })
      )
    ).toBeDefined()
    expect(
      screen.getByText(t('install.plan.freeAppsValue', { used: 1, limit: 3 }))
    ).toBeDefined()
    expect(screen.getByText(t('install.plan.certificateReused'))).toBeDefined()
  })

  it('waits for a device before Install can be pressed', async () => {
    await renderApp('/install', { devices: createFakeDeviceFeed(false, []) })
    const button = await installButton()
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(
      await screen.findByText(t('install.readiness.noDevice'))
    ).toBeDefined()
  })

  it('does not call a pending Apple ID ready', async () => {
    const engine = createFakeEngineClient({
      delayMs: 0,
      overrides: { listAccounts: async () => new Promise(() => {}) }
    })
    await renderApp('/install', { engine })

    const button = await installButton()
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(true))
    expect(
      await screen.findByText(t('install.readiness.checking'))
    ).toBeDefined()
  })

  it('does not call the install ready while its plan is still being read', async () => {
    const engine = createFakeEngineClient({
      delayMs: 0,
      overrides: { planInstall: async () => new Promise(() => {}) }
    })
    await renderApp('/install', { engine })

    const button = await installButton()
    expect(
      await screen.findByText(t('downloadProgress.checking'))
    ).toBeDefined()
    expect(button.hasAttribute('disabled')).toBe(true)
  })

  it('explains and blocks an incompatible app before the install starts', async () => {
    await renderApp('/install', { scenario: 'sidestore-unsupported' })

    expect(
      await screen.findByText(
        t('compatibility.needsIos', { needs: '27.0', has: '26.1' })
      )
    ).toBeDefined()
    expect(
      screen.getAllByText(t('errors.signer.unsupported_ios.title')).length
    ).toBeGreaterThan(0)
    const button = await installButton()
    expect(button.hasAttribute('disabled')).toBe(true)
  })
})

describe('installing SideStore', () => {
  it('runs every step and ends with what to do on the device', async () => {
    const { user, links } = await startInstall()

    expect(await completedTitle()).toBeDefined()
    const steps = screen.getByRole('list', { name: t('install.run.steps') })
    const states = within(steps)
      .getAllByRole('listitem')
      .map((item) => item.dataset.state)
    expect(states).toHaveLength(15)
    expect(states.every((state) => state === 'done')).toBe(true)
    expect(
      screen.getByText(t('install.done.title', { app: APP, device: 'iPhone' }))
    ).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('install.done.validation') })
    )
    expect(links.opened).toHaveLength(1)
    const report = new URL(links.opened[0] as string)
    expect(`${report.origin}${report.pathname}`).toBe(
      'https://github.com/praveetgupta/signet/issues/new'
    )
    expect(report.searchParams.get('template')).toBe('device-validation.yml')
    expect(report.searchParams.get('version')).toBe('0.0.0-test')
    expect(report.searchParams.get('computer')).toBe('Linux')
    expect(report.searchParams.get('device')).toBe(
      'iPhone 16 Pro (iPhone17,1), iOS 26.1'
    )
    expect(report.searchParams.get('connection')).toBe('USB')
    expect(report.searchParams.get('flow')).toBe('SideStore installation')
    expect(report.searchParams.get('result')).toBe('Worked')
    expect(report.searchParams.get('details')).toBe(
      'The flow completed successfully.'
    )
    expect(decodeURIComponent(report.search)).not.toContain('example.com')
    expect(decodeURIComponent(report.search)).not.toContain('00008030')
  })

  it('asks for the password and the second factor during the run', async () => {
    const { user } = await startInstall('two-factor')

    const password = await findDialog('prompts.password.title')
    await user.type(
      within(password).getByLabelText(t('prompts.password.label'), {
        exact: false
      }),
      'secret'
    )
    await user.click(
      within(password).getByRole('button', { name: t('prompts.continue') })
    )
    const code = await findDialog('prompts.code.title')
    await user.type(within(code).getByRole('textbox'), '123456')
    await user.click(
      within(code).getByRole('button', { name: t('prompts.code.verify') })
    )

    expect(await completedTitle()).toBeDefined()
  })

  it('says what failed and its first fix, copies diagnostics without secrets, and continues from the checkpoint', async () => {
    const { user, clipboard, links } = await startInstall('device-locked')

    const box = await screen.findByRole('alert')
    expect(within(box).getByText(t('errors.device.locked.title'))).toBeDefined()
    expect(within(box).getByText(t('recovery.unlock-device'))).toBeDefined()
    expect(
      within(box).getByText(t('recovery.fix.unlockDevice.how'))
    ).toBeDefined()
    await user.click(
      screen.getByRole('button', { name: t('install.failed.copy') })
    )
    await waitFor(() => expect(clipboard.written).toHaveLength(1))
    const [diagnostics] = clipboard.written
    expect(diagnostics).toContain('computer: Linux')
    expect(diagnostics).toContain('code: device.locked')
    expect(diagnostics).toContain('computer: Linux')
    expect(diagnostics).toContain(
      'device: iPhone 16 Pro (iPhone17,1), iOS 26.1'
    )
    expect(diagnostics).toContain('step: Install on the device (install-0)')
    expect(diagnostics).toContain(
      'install: SideStore, Stable (sidestore, stable)'
    )
    expect(diagnostics).not.toContain('example.com')

    await user.click(
      screen.getByRole('button', { name: t('recovery.report-issue') })
    )
    expect(links.opened).toHaveLength(1)
    const report = new URL(links.opened[0] as string)
    expect(`${report.origin}${report.pathname}`).toBe(
      'https://github.com/praveetgupta/signet/issues/new'
    )
    expect(report.searchParams.get('template')).toBe('bug.yml')
    expect(report.searchParams.get('title')).toBe(
      'Install failed: device.locked'
    )
    expect(report.searchParams.get('what')).toBe(
      'Signet failed with error code `device.locked`.'
    )
    expect(report.searchParams.get('version')).toBe('0.0.0-test')
    expect(report.searchParams.get('platform')).toBe('Linux')
    expect(report.searchParams.get('device')).toBe(
      'iPhone 16 Pro (iPhone17,1), iOS 26.1'
    )
    expect(report.searchParams.get('logs')).toBe(diagnostics)
    expect(report.searchParams.get('body')).toBeNull()

    // The first fix continues the run already, so Try again isn't offered twice.
    const tryAgain = within(box).getAllByRole('button', {
      name: t('recovery.retry')
    })
    expect(tryAgain).toHaveLength(1)
    await user.click(tryAgain[0] as HTMLElement)
    expect(await completedTitle()).toBeDefined()
  })

  it('opens and copies the Apple Devices store link when device support is missing', async () => {
    const { user, links, clipboard } = await startInstall('device-support', {
      system: 'windows'
    })

    const box = await screen.findByRole('alert')
    expect(
      within(box).getByText(t('recovery.install-device-support'))
    ).toBeDefined()
    expect(box.textContent).toContain(t('guide.computer.service.fixWindows'))
    expect(box.textContent).toContain(APPLE_DEVICES_STORE_URL)
    await user.click(
      within(box).getByRole('button', { name: t('recovery.fix.open') })
    )
    expect(links.opened).toEqual([APPLE_DEVICES_STORE_URL])
    await user.click(
      within(box).getByRole('button', { name: t('recovery.fix.copy') })
    )
    await waitFor(() => expect(clipboard.written).toHaveLength(1))
    expect(clipboard.written[0]).toBe(APPLE_DEVICES_STORE_URL)
    await user.click(
      within(box).getByRole('button', { name: t('recovery.fix.done') })
    )
    expect(await completedTitle()).toBeDefined()
  })

  it('does not offer the Microsoft Store link on Linux', async () => {
    await startInstall('device-support')

    const box = await screen.findByRole('alert')
    expect(box.textContent).toContain(t('guide.computer.service.fixLinux'))
    expect(box.textContent).not.toContain(APPLE_DEVICES_STORE_URL)
    expect(
      within(box).queryByRole('button', { name: t('recovery.fix.open') })
    ).toBeNull()
    expect(
      within(box).queryByRole('button', { name: t('recovery.fix.copy') })
    ).toBeNull()
    expect(
      within(box).getByRole('button', { name: t('recovery.fix.done') })
    ).toBeDefined()
  })

  it('goes back to the Install page after a failure, to choose another app', async () => {
    const { user } = await startInstall('device-locked')
    const box = await screen.findByRole('alert')
    expect(box.textContent).not.toContain('device.locked')
    await user.click(
      within(box).getByRole('button', { name: t('install.run.backToInstall') })
    )

    await user.click(
      await screen.findByRole('radio', {
        name: (name) =>
          name.startsWith(t('install.variant.livecontainer.title'))
      })
    )
    expect(
      await screen.findByRole('button', {
        name: t('install.home.install', {
          app: t('install.variant.livecontainer.title')
        })
      })
    ).toBeDefined()
  })

  it('offers another Apple ID after a ban, without the blocked one, and starts again with it', async () => {
    const { user, services } = await startInstall('profile-banned')
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', {
        name: t('recovery.fix.switchAccount.button')
      })
    )
    const dialog = await findDialog('recovery.switchAccount.title')
    const current = within(dialog).getByRole('button', {
      name: /work@example\.com/
    })
    expect(current.hasAttribute('disabled')).toBe(true)
    await user.click(
      within(dialog).getByRole('button', { name: /studio@example\.com/ })
    )

    expect(services.preferences.read('selection.account')).toBe(
      'studio@example.com'
    )
    // studio@ has two teams: the new run asks which one signs.
    expect(await findDialog('prompts.team.title')).toBeDefined()
  })

  it('offers another team when the remembered one is full, and starts again with it', async () => {
    const engine = createFakeEngineClient({
      scenario: 'team-limit',
      delayMs: 0,
      appleDelayMs: 0
    })
    const installs = vi.spyOn(engine, 'installSideStore')
    const { user } = await startInstall(undefined, { engine })
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', {
        name: t('recovery.fix.chooseTeam.button')
      })
    )
    const dialog = await findDialog('prompts.team.title')
    const current = within(dialog).getByRole('button', {
      name: /Personal team/
    })
    expect(current.hasAttribute('disabled')).toBe(true)
    await user.click(
      within(dialog).getByRole('button', { name: /Example Studio/ })
    )

    expect(await completedTitle()).toBeDefined()
    expect(installs.mock.calls.length).toBeGreaterThan(1)
    expect(installs.mock.calls[1]?.[0].teamId).toBe(STUDIO_TEAM.id)
  })

  it('starts again on the other channel when the app needs a newer iOS', async () => {
    const { user } = await startInstall('unsupported-ios')
    const box = await screen.findByRole('alert')
    for (const name of [
      t('recovery.fix.chooseAnotherIpa.button'),
      t('recovery.fix.importIpa.button')
    ])
      expect(within(box).queryByRole('button', { name })).toBeNull()
    await user.click(
      within(box).getByRole('button', {
        name: t('recovery.fix.chooseAnotherChannel.button', {
          channel: t('install.channel.nightly')
        })
      })
    )
    expect(await completedTitle()).toBeDefined()
  })

  it('says when the next App ID frees, from the install’s plan', async () => {
    await startInstall('app-id-quota')
    const box = await screen.findByRole('alert')
    expect(box.textContent).toContain(t('recovery.wait-for-app-id-slot'))
    expect(box.textContent).toMatch(/Oct 19, 2026|19 Oct 2026/)
  })

  it('shows the free apps on the device in the run’s summary', async () => {
    await startInstall()
    expect(
      await screen.findByText(
        t('install.plan.freeAppsValue', { used: 1, limit: 3 })
      )
    ).toBeDefined()
  })

  it('asks which certificate to revoke, warns about SideStore’s, and revokes only after confirming', async () => {
    const { user } = await startInstall('certificate-limit')
    const dialog = await findDialog('prompts.revoke.title')
    const confirm = within(dialog).getByRole('button', {
      name: t('prompts.revoke.confirm')
    })
    expect(confirm.hasAttribute('disabled')).toBe(true)
    const options = within(dialog).getAllByRole('radio')
    expect(options[0]?.closest('label')?.textContent).toContain(
      t('prompts.suggested')
    )
    expect(
      within(dialog).getByText(t('prompts.revoke.sidestoreWarning'))
    ).toBeDefined()

    await user.click(
      within(dialog).getByRole('radio', {
        name: new RegExp(t('prompts.revoke.sidestore'))
      })
    )
    await user.click(confirm)
    expect(await completedTitle()).toBeDefined()
  })

  it('asks which app to remove when the free-app limit is reached', async () => {
    const { user } = await startInstall('free-app-limit')
    const dialog = await findDialog('prompts.remove.title')
    const [first] = within(dialog).getAllByRole('radio')
    await user.click(first as HTMLElement)
    await user.click(
      within(dialog).getByRole('button', { name: t('prompts.remove.confirm') })
    )
    expect(await completedTitle()).toBeDefined()
  })

  it('asks which team signs, in one click', async () => {
    const { user } = await startInstall('two-teams')
    const dialog = await findDialog('prompts.team.title')
    await user.click(
      within(dialog).getByRole('button', { name: /Example Studio/ })
    )
    expect(await completedTitle()).toBeDefined()
  })

  it('stops the run where it was when a question is cancelled', async () => {
    const { user } = await startInstall('certificate-limit')
    const dialog = await findDialog('prompts.revoke.title')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('install.run.cancelInstall')
      })
    )

    expect(
      await screen.findByText(
        t('install.cancelled.title', { step: t('install.steps.certificate') })
      )
    ).toBeDefined()
    expect(
      screen.getByRole('button', { name: t('install.cancelled.resume') })
    ).toBeDefined()
  })

  it('keeps going in other sections, with a badge on Install', async () => {
    const { user } = await startInstall('two-factor')
    expect(await screen.findByTestId('install-running')).toBeDefined()

    await user.click(sidebarLink('nav.logs'))
    expect(
      within(sidebarLink('nav.install')).getByText(t('nav.installRunning'))
    ).toBeDefined()
    // The run's question shows over any section.
    expect(await findDialog('prompts.password.title')).toBeDefined()
  })
})
