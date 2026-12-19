// The Apps page against the fake Engine over the rpc memory transport: the installed apps soonest first with their
// expiry and source, Refresh and Update (a run, then the list read again), Remove, other tools' apps, an expired
// app refreshed by hand or by itself, a failed refresh, and the automatic-refresh settings.
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { ErrorCode, SignetError } from '@signet/kernel'
import { StepLabel } from '@signet/rpc'
import { t } from '@ui/__tests__/test-i18n.ts'
import {
  renderApp,
  type TestServicesOptions
} from '@ui/__tests__/test-services.tsx'
import { createFakeEngine } from '@ui/services/engine/fake/fake-engine.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import { startScriptedRun } from '@ui/services/engine/fake/scripted-run.ts'
import { AutoRefreshKey } from '@ui/state/auto-refresh/constants.ts'

vi.mock('@ui/state/auto-refresh/constants.ts', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@ui/state/auto-refresh/constants.ts')>()

  return {
    ...actual,
    AUTO_REFRESH_RETRY_DELAYS_MS: [25, 50]
  }
})

const LIVECONTAINER = 'LiveContainer - BETA NOT MEANT FOR USE YET'
const AUTO_OFF = { [AutoRefreshKey.isOn]: 'false' }
const NEW_PROFILE_EXPIRY = /Expires in [67] days/

const open = async (options: TestServicesOptions = {}) => {
  const user = userEvent.setup()

  await renderApp('/apps', { preferences: AUTO_OFF, ...options })
  await screen.findByRole('list', { name: t('apps.list.title') })

  return user
}

/** These attention tests play a hidden desktop window; jsdom otherwise reports focus. */
const hideWindowFocus = () => {
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
  onTestFinished(() => focus.mockRestore())
}

const failingRefreshRun = (error: SignetError) =>
  startScriptedRun({
    pipelineId: 'refreshApps',
    steps: [
      {
        stepId: 'install-0',
        labelKey: StepLabel.install,
        run: async () => {
          throw error
        }
      }
    ],
    initial: {},
    delayMs: 0
  })

const rowOf = async (name: string) =>
  waitFor(() => {
    const row = within(screen.getByRole('list', { name: t('apps.list.title') }))
      .getAllByRole('listitem')
      .find((item) => item.textContent?.includes(name))

    if (!row) throw new Error(`no row for ${name}`)

    return row
  })

const names = () =>
  within(screen.getByRole('list', { name: t('apps.list.title') }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')

describe('the Apps page', () => {
  it('lists the apps Signet installed, soonest first, with their expiry, source and update', async () => {
    await open()

    const rows = await waitFor(() => {
      const found = names()

      if (found.length < 3) throw new Error('not loaded')

      return found
    })

    expect(rows[0]).toContain(LIVECONTAINER)
    expect(rows[1]).toContain('SideStore')
    expect(rows[1]).toContain('0.7.0-alpha')
    expect(rows[1]).not.toContain('0.7.0-20260911.328+6032424a')
    expect(rows[2]).toContain('CometPlayer')
    expect(rows[1]).toContain(
      t('apps.from', { source: t('preload.sources.catalogName') })
    )
    expect(rows[2]).toContain(t('apps.from', { source: 'CometPlayer.ipa' }))
    expect(rows[0]).toContain(t('apps.updateTo', { version: '2.1.2' }))
    expect(
      within(
        screen.getByRole('list', { name: t('apps.others.title') })
      ).getByText('Delta')
    ).toBeDefined()
  })

  it('shows validated catalog/source artwork and keeps the letter fallback for unknown apps', async () => {
    await open()

    await waitFor(async () =>
      expect(
        (await rowOf('SideStore')).querySelector('span[style*="url("]')
      ).not.toBeNull()
    )
    const cometPlayer = await rowOf('CometPlayer')
    expect(cometPlayer.querySelector('span[style*="url("]')).toBeNull()
    expect(within(cometPlayer).getByText('C')).toBeDefined()

    const delta = within(
      screen.getByRole('list', { name: t('apps.others.title') })
    )
      .getByText('Delta')
      .closest('li')
    await waitFor(() =>
      expect(delta?.querySelector('span[style*="url("]')).not.toBeNull()
    )
  })

  it('refreshes an app: a run, then a new expiry', async () => {
    const user = await open()
    const cometPlayer = await rowOf('CometPlayer')

    await user.click(
      within(cometPlayer).getByRole('button', { name: t('apps.refresh') })
    )
    await waitFor(async () =>
      expect((await rowOf('CometPlayer')).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
    )
  })

  it('cancels a refresh from the Apps page while it runs', async () => {
    // With two teams the run stops to ask which one: it's still going when Cancel is pressed.
    const user = await open({ scenario: 'two-teams' })
    const cometPlayer = await rowOf('CometPlayer')

    await user.click(
      within(cometPlayer).getByRole('button', { name: t('apps.refresh') })
    )
    await user.click(
      await screen.findByRole('button', { name: t('apps.cancelRefresh') })
    )

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: t('apps.cancelRefresh') })
      ).toBeNull()
    )
  })

  it('calls cancelling an update cancelling the install, not the refresh', async () => {
    // With two teams the run stops to ask which one: it's still going when Cancel is pressed.
    const user = await open({ scenario: 'two-teams' })

    await user.click(
      within(await rowOf(LIVECONTAINER)).getByRole('button', {
        name: t('apps.update')
      })
    )
    await user.click(
      await screen.findByRole('button', {
        name: t('install.run.cancelInstall')
      })
    )

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: t('install.run.cancelInstall') })
      ).toBeNull()
    )
  })

  it('installs SideStore again on Refresh, saying why, so its own screen shows the new date', async () => {
    const user = await open()

    await user.click(
      within(await rowOf('SideStore')).getByRole('button', {
        name: t('apps.refresh')
      })
    )
    await waitFor(async () =>
      expect((await rowOf('SideStore')).textContent).toMatch(NEW_PROFILE_EXPIRY)
    )
  })

  it('updates an app from its source to the newer version', async () => {
    const user = await open()

    await user.click(
      within(await rowOf(LIVECONTAINER)).getByRole('button', {
        name: t('apps.update')
      })
    )
    await waitFor(async () =>
      expect((await rowOf(LIVECONTAINER)).textContent).toContain('2.1.2')
    )
    expect((await rowOf(LIVECONTAINER)).textContent).not.toContain(
      t('apps.updateTo', { version: '2.1.2' })
    )
  })

  it('updates an app installed from the catalog through the catalog', async () => {
    const user = await open()
    await waitFor(async () =>
      expect((await rowOf('StikDebug')).textContent).toContain(
        t('apps.updateTo', { version: '3.4.0' })
      )
    )
    const row = await rowOf('StikDebug')
    await user.click(
      within(row).getByRole('button', { name: t('apps.update') })
    )
    await waitFor(async () =>
      expect((await rowOf('StikDebug')).textContent).not.toContain(
        t('apps.updateTo', { version: '3.4.0' })
      )
    )
    expect((await rowOf('StikDebug')).textContent).toContain('3.4.0')
  })

  it('removes an app after asking', async () => {
    const user = await open()

    await user.click(
      within(await rowOf('CometPlayer')).getByRole('button', {
        name: t('apps.removeApp', { name: 'CometPlayer' })
      })
    )

    const dialog = await screen.findByRole('alertdialog')

    await user.click(
      within(dialog).getByRole('button', { name: t('apps.remove') })
    )
    await waitFor(() =>
      expect(names().some((row) => row.includes('CometPlayer'))).toBe(false)
    )
  })

  it('says when an app expired, and refreshes it on request', async () => {
    const user = await open({ scenario: 'apps-expired' })

    await user.click(
      await screen.findByRole('button', {
        name: t('apps.expired.refresh', { count: 1 })
      })
    )
    await waitFor(async () =>
      expect((await rowOf('CometPlayer')).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
    )
    expect(screen.queryByText(t('apps.expired.title', { count: 1 }))).toBeNull()
  })

  it('lists an app whose profile iOS removed as expired, and refreshes it on request', async () => {
    const user = await open({ scenario: 'apps-profile-gone' })

    expect((await rowOf('CometPlayer')).textContent).toContain(
      t('apps.expiry.gone')
    )
    await user.click(
      await screen.findByRole('button', {
        name: t('apps.expired.refresh', { count: 1 })
      })
    )
    await waitFor(async () =>
      expect((await rowOf('CometPlayer')).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
    )
  })

  it('refreshes an expired app by itself when automatic refresh is on', async () => {
    await renderApp('/apps', { scenario: 'apps-expired' })

    await waitFor(async () =>
      expect((await rowOf('CometPlayer')).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
    )
  })

  it('updates apps signed by different teams in separate queued runs', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-updates-two-teams',
      delayMs: 0,
      appleDelayMs: 0,
      condensedRuns: true
    })
    const installRuns = vi.spyOn(backing, 'installApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const user = userEvent.setup()

    await renderApp('/apps', { engine, preferences: AUTO_OFF })
    await screen.findByRole('list', { name: t('apps.list.title') })
    await waitFor(
      () =>
        expect(
          screen.getByRole('button', {
            name: t('apps.updateAll', { count: 3 })
          })
        ).toBeDefined(),
      { timeout: 3000 }
    )
    await user.click(
      screen.getByRole('button', {
        name: t('apps.updateAll', { count: 3 })
      })
    )

    await waitFor(() => expect(installRuns).toHaveBeenCalledTimes(2), {
      timeout: 8000
    })
    // Calls only say each run started. Wait for their handles so a slow parallel test run cannot mistake
    // unfinished fake work for a missing update.
    await Promise.all(
      installRuns.mock.results.map((result) => {
        if (result.type !== 'return') throw new Error('install run rejected')
        return result.value.result
      })
    )
    const runTeams = installRuns.mock.calls.map(([input]) => input.teamId)
    expect([...new Set(runTeams)].sort()).toEqual(['FAKETEAM01', 'FAKETEAM02'])
    expect(
      Object.fromEntries(
        installRuns.mock.calls.map(([input]) => [
          input.teamId,
          input.apps.length
        ])
      )
    ).toEqual({ FAKETEAM01: 2, FAKETEAM02: 1 })
    await waitFor(async () => {
      expect((await rowOf('CometPlayer')).textContent).toContain('2.5.0')
      expect((await rowOf(LIVECONTAINER)).textContent).toContain('2.1.2')
      expect((await rowOf('StikDebug')).textContent).toContain('3.4.0')
    })
  })

  it('refreshes apps signed by different teams in separate sequential runs', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired-two-teams',
      delayMs: 0,
      appleDelayMs: 0
    })
    const plans = vi.spyOn(backing, 'refreshPlan')
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })

    await renderApp('/apps', { engine })
    await screen.findByRole('list', { name: t('apps.list.title') })

    await waitFor(() => expect(refreshRuns).toHaveBeenCalledTimes(2), {
      timeout: 8000
    })
    const plannedTeams = plans.mock.calls.map(([query]) => query.teamId)
    const runTeams = refreshRuns.mock.calls.map(([input]) => input.teamId)
    expect([...new Set(plannedTeams)].sort()).toEqual([
      'FAKETEAM01',
      'FAKETEAM02'
    ])
    expect(runTeams).toEqual(plannedTeams)
    await waitFor(async () => {
      expect((await rowOf('CometPlayer')).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
      expect((await rowOf(LIVECONTAINER)).textContent).toMatch(
        NEW_PROFILE_EXPIRY
      )
    })
  })

  it('reserves every automatic team before the first certificate answer', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired-two-teams',
      delayMs: 0,
      appleDelayMs: 0,
      condensedRuns: true
    })
    const originalPlan = backing.refreshPlan
    let openFirstPlan!: () => void
    const firstPlanGate = new Promise<void>((resolve) => {
      openFirstPlan = resolve
    })
    let firstTeamPlan = true
    const plans = vi
      .spyOn(backing, 'refreshPlan')
      .mockImplementation(async (query, signal) => {
        if (query.teamId === 'FAKETEAM01' && firstTeamPlan) {
          firstTeamPlan = false
          await firstPlanGate
        }

        return originalPlan(query, signal)
      })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })

    const rendered = await renderApp('/apps', { engine })
    await screen.findByRole('list', { name: t('apps.list.title') })
    await waitFor(() => expect(plans).toHaveBeenCalledTimes(1))
    const saved = JSON.parse(
      rendered.services.preferences.read(AutoRefreshKey.attempts) ?? '{}'
    ) as { attempts?: Record<string, unknown> }
    expect(Object.keys(saved.attempts ?? {})).toHaveLength(2)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })

    expect(plans).toHaveBeenCalledTimes(1)
    openFirstPlan()
    await waitFor(() => expect(refreshRuns).toHaveBeenCalledTimes(2), {
      timeout: 8000
    })
    expect(plans.mock.calls.map(([query]) => query.teamId).slice(0, 2)).toEqual(
      ['FAKETEAM01', 'FAKETEAM02']
    )
  })

  it('tries automatic refresh again after a passing failure instead of giving up for that expiry', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired-offline',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    await renderApp('/apps', { engine })

    await waitFor(() => expect(refreshRuns).toHaveBeenCalledOnce(), {
      timeout: 8000
    })
    const first = refreshRuns.mock.results[0]
    if (first?.type !== 'return') throw new Error('first automatic try missing')
    await first.value.result
    expect(
      await screen.findByText(
        t('apps.failed.title', { reason: t('errors.net.offline.title') }),
        undefined,
        { timeout: 3000 }
      )
    ).toBeDefined()
    await waitFor(() => expect(refreshRuns).toHaveBeenCalledTimes(2), {
      timeout: 8000
    })
    const retry = refreshRuns.mock.results[1]
    if (retry?.type !== 'return') throw new Error('automatic retry missing')
    await retry.value.result
    await waitFor(
      async () =>
        expect((await rowOf('CometPlayer')).textContent).toMatch(
          NEW_PROFILE_EXPIRY
        ),
      { timeout: 3000 }
    )
  })

  it('reveals the desktop window when automatic refresh waits for an answer', async () => {
    hideWindowFocus()
    const reveal = vi.fn(async () => undefined)

    await renderApp('/apps', {
      scenario: 'apps-expired-certificate-limit',
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      }
    })

    await waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 3000 })
  })

  it('uses a native notification instead of revealing for an automatic question', async () => {
    hideWindowFocus()
    const reveal = vi.fn(async () => undefined)
    const showAttention = vi.fn(async () => true)

    await renderApp('/apps', {
      scenario: 'apps-expired-certificate-limit',
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      },
      notifications: { showAttention }
    })

    await waitFor(() => expect(showAttention).toHaveBeenCalled(), {
      timeout: 3000
    })
    expect(showAttention).toHaveBeenCalledWith({
      kind: 'automatic-refresh-question',
      title: t('apps.auto.notifyQuestion.title'),
      body: t('apps.auto.notifyQuestion.body')
    })
    expect(reveal).not.toHaveBeenCalled()
  })

  it('falls back to revealing when a notification is unavailable', async () => {
    hideWindowFocus()
    const reveal = vi.fn(async () => undefined)
    const showAttention = vi.fn(async () => false)

    await renderApp('/apps', {
      scenario: 'apps-expired-certificate-limit',
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      },
      notifications: { showAttention }
    })

    await waitFor(() => expect(showAttention).toHaveBeenCalled(), {
      timeout: 3000
    })
    await waitFor(() => expect(reveal).toHaveBeenCalled(), { timeout: 3000 })
  })

  it('gets no attention while the window already has focus', async () => {
    const reveal = vi.fn(async () => undefined)
    const showAttention = vi.fn(async () => true)

    await renderApp('/apps', {
      scenario: 'apps-expired-certificate-limit',
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      },
      notifications: { showAttention }
    })

    expect(
      await screen.findByRole(
        'dialog',
        { name: t('prompts.revoke.title') },
        { timeout: 3000 }
      )
    ).toBeDefined()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(showAttention).not.toHaveBeenCalled()
    expect(reveal).not.toHaveBeenCalled()
  })

  it('lets automatic refresh ask visibly when the Apple session expired', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired-session-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const reveal = vi.fn(async () => undefined)

    await renderApp('/apps', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      }
    })
    await screen.findByRole('list', { name: t('apps.list.title') })

    expect(
      await screen.findByRole(
        'dialog',
        { name: t('prompts.password.title') },
        { timeout: 3000 }
      )
    ).toBeDefined()
    expect(refreshRuns).toHaveBeenCalled()
    await waitFor(() => expect(reveal).toHaveBeenCalled())
    const revealOrder = reveal.mock.invocationCallOrder[0]
    const refreshOrder = refreshRuns.mock.invocationCallOrder[0]
    if (revealOrder === undefined || refreshOrder === undefined)
      throw new Error('reveal and refresh call order missing')
    expect(revealOrder).toBeLessThan(refreshOrder)
  })

  it('notifies before automatic reauthentication instead of revealing', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired-session-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const reveal = vi.fn(async () => undefined)
    const showAttention = vi.fn(async () => true)

    await renderApp('/apps', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      },
      notifications: { showAttention }
    })

    expect(
      await screen.findByRole(
        'dialog',
        { name: t('prompts.password.title') },
        { timeout: 3000 }
      )
    ).toBeDefined()
    expect(refreshRuns).toHaveBeenCalled()
    expect(showAttention).toHaveBeenCalledWith({
      kind: 'automatic-refresh-question',
      title: t('apps.auto.notifyQuestion.title'),
      body: t('apps.auto.notifyQuestion.body')
    })
    expect(reveal).not.toHaveBeenCalled()
    const attentionOrder = showAttention.mock.invocationCallOrder[0]
    const refreshOrder = refreshRuns.mock.invocationCallOrder[0]
    if (attentionOrder === undefined || refreshOrder === undefined)
      throw new Error('attention and refresh call order missing')
    expect(attentionOrder).toBeLessThan(refreshOrder)
  })

  it('postpones an expired-session refresh when the window cannot be shown', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired-session-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const originalPlan = backing.refreshPlan.bind(backing)
    let planSettled = false
    vi.spyOn(backing, 'refreshPlan').mockImplementation(async (query) => {
      try {
        return await originalPlan(query)
      } finally {
        planSettled = true
      }
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })

    await renderApp('/apps', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal: vi.fn(async () => {
          throw new Error('no window')
        })
      }
    })
    await screen.findByRole('list', { name: t('apps.list.title') })
    await waitFor(() => expect(planSettled).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(refreshRuns).not.toHaveBeenCalled()
  })

  it('postpones automatic refresh when the certificate check does not answer', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired-plan-offline',
      delayMs: 0,
      appleDelayMs: 0
    })
    const originalPlan = backing.refreshPlan.bind(backing)
    let planSettled = false
    vi.spyOn(backing, 'refreshPlan').mockImplementation(async (query) => {
      try {
        return await originalPlan(query)
      } finally {
        planSettled = true
      }
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })

    await renderApp('/apps', { engine })
    await screen.findByRole('list', { name: t('apps.list.title') })
    await waitFor(() => expect(planSettled).toBe(true))
    // Once the plan answer settles, starting its run is microtask-only; one macrotask is enough to catch it.
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(refreshRuns).not.toHaveBeenCalled()
  })

  it('makes the final failed certificate check visible instead of expiring silently', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired-plan-offline',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const reveal = vi.fn(async () => undefined)

    await renderApp('/apps', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      }
    })
    await screen.findByRole('list', { name: t('apps.list.title') })

    await waitFor(() => expect(refreshRuns).toHaveBeenCalled(), {
      timeout: 3000
    })
    await waitFor(() => expect(reveal).toHaveBeenCalled())
    const revealOrder = reveal.mock.invocationCallOrder[0]
    const refreshOrder = refreshRuns.mock.invocationCallOrder[0]
    if (revealOrder === undefined || refreshOrder === undefined)
      throw new Error('reveal and refresh call order missing')
    expect(revealOrder).toBeLessThan(refreshOrder)
  })

  it('shows a deterministic certificate-check failure once instead of retrying it silently', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const error = new SignetError(ErrorCode.DeviceLocked)
    const plans = vi.spyOn(backing, 'refreshPlan').mockRejectedValue(error)
    const refreshRuns = vi
      .spyOn(backing, 'refreshApps')
      .mockImplementation(
        () =>
          failingRefreshRun(error) as unknown as ReturnType<
            typeof backing.refreshApps
          >
      )
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const showAttention = vi.fn(async () => true)

    const { history } = await renderApp('/settings', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal: vi.fn(async () => undefined)
      },
      notifications: { showAttention }
    })
    await waitFor(() => expect(history.location.pathname).toBe('/apps'), {
      timeout: 3000
    })
    await screen.findByRole('list', { name: t('apps.list.title') })

    await waitFor(() => expect(refreshRuns).toHaveBeenCalledOnce(), {
      timeout: 3000
    })
    await waitFor(() => expect(showAttention).toHaveBeenCalledOnce())
    const attentionOrder = showAttention.mock.invocationCallOrder[0]
    const refreshOrder = refreshRuns.mock.invocationCallOrder[0]
    if (attentionOrder === undefined || refreshOrder === undefined)
      throw new Error('attention and refresh call order missing')
    expect(attentionOrder).toBeLessThan(refreshOrder)
    // The mocked backoff would allow two more silent tries within this window.
    await new Promise((resolve) => setTimeout(resolve, 90))
    expect(plans).toHaveBeenCalledOnce()
    expect(refreshRuns).toHaveBeenCalledOnce()
    expect(showAttention).toHaveBeenCalledOnce()
    expect(
      screen.getByText(
        t('apps.failed.title', { reason: t('errors.device.locked.title') })
      )
    ).toBeDefined()
  })

  it('notifies immediately when automatic refresh cannot succeed by waiting', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi
      .spyOn(backing, 'refreshApps')
      .mockImplementation(
        () =>
          failingRefreshRun(
            new SignetError(ErrorCode.DeviceLocked)
          ) as unknown as ReturnType<typeof backing.refreshApps>
      )
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const reveal = vi.fn(async () => undefined)
    const showAttention = vi.fn(async () => true)

    const { history } = await renderApp('/settings', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal
      },
      notifications: { showAttention }
    })
    await waitFor(() => expect(history.location.pathname).toBe('/apps'), {
      timeout: 3000
    })
    await screen.findByRole('list', { name: t('apps.list.title') })

    await waitFor(() => expect(showAttention).toHaveBeenCalled(), {
      timeout: 3000
    })
    expect(showAttention).toHaveBeenCalledWith({
      kind: 'automatic-refresh-failed',
      title: t('apps.auto.notifyFailed.title'),
      body: t('apps.auto.notifyFailed.body')
    })
    expect(reveal).not.toHaveBeenCalled()
    // The mocked backoff would allow two more tries within this window if the deterministic failure were still retried.
    await new Promise((resolve) => setTimeout(resolve, 90))
    expect(refreshRuns).toHaveBeenCalledOnce()
    expect(showAttention).toHaveBeenCalledOnce()
    expect(
      screen.getByText(
        t('apps.failed.title', { reason: t('errors.device.locked.title') })
      )
    ).toBeDefined()
  })

  it('does not navigate a focused window when automatic refresh fails', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi
      .spyOn(backing, 'refreshApps')
      .mockImplementation(
        () =>
          failingRefreshRun(
            new SignetError(ErrorCode.DeviceLocked)
          ) as unknown as ReturnType<typeof backing.refreshApps>
      )
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })

    const { history, records } = await renderApp('/settings', { engine })

    await waitFor(
      () =>
        expect(
          records.some(
            ({ msg }) =>
              msg ===
              'automatic refresh cannot succeed by waiting; getting attention'
          )
        ).toBe(true),
      { timeout: 3000 }
    )
    expect(refreshRuns).toHaveBeenCalledOnce()
    expect(history.location.pathname).toBe('/settings')
  })

  it('keeps bounded backoff for a transient failure before its final notification', async () => {
    hideWindowFocus()
    const backing = createFakeEngine({
      scenario: 'apps-expired',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi
      .spyOn(backing, 'refreshApps')
      .mockImplementation(
        () =>
          failingRefreshRun(
            new SignetError(ErrorCode.Offline)
          ) as unknown as ReturnType<typeof backing.refreshApps>
      )
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const showAttention = vi.fn(async () => true)

    await renderApp('/apps', {
      engine,
      backgroundMode: {
        isEnabled: vi.fn(async () => false),
        setEnabled: vi.fn(async () => undefined),
        reveal: vi.fn(async () => undefined)
      },
      notifications: { showAttention }
    })
    await screen.findByRole('list', { name: t('apps.list.title') })

    await waitFor(() => expect(refreshRuns).toHaveBeenCalledTimes(3), {
      timeout: 3000
    })
    await waitFor(() => expect(showAttention).toHaveBeenCalledOnce(), {
      timeout: 3000
    })
    const finalRunOrder = refreshRuns.mock.invocationCallOrder[2]
    const attentionOrder = showAttention.mock.invocationCallOrder[0]
    if (finalRunOrder === undefined || attentionOrder === undefined)
      throw new Error('final run and attention call order missing')
    expect(attentionOrder).toBeGreaterThan(finalRunOrder)
    expect(showAttention).toHaveBeenCalledWith({
      kind: 'automatic-refresh-failed',
      title: t('apps.auto.notifyFailed.title'),
      body: t('apps.auto.notifyFailed.body')
    })
    // Three is the whole bounded budget: no fourth silent try follows.
    await new Promise((resolve) => setTimeout(resolve, 90))
    expect(refreshRuns).toHaveBeenCalledTimes(3)
  })

  it('still lets a manual refresh go on when the plan check does not answer', async () => {
    const backing = createFakeEngine({
      scenario: 'apps-expired-plan-offline',
      delayMs: 0,
      appleDelayMs: 0
    })
    const refreshRuns = vi.spyOn(backing, 'refreshApps')
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: backing
    })
    const user = await open({ engine })

    await user.click(
      within(await rowOf('CometPlayer')).getByRole('button', {
        name: t('apps.refresh')
      })
    )

    await waitFor(() => expect(refreshRuns).toHaveBeenCalled())
  })

  it('shows nothing to refresh before anything is installed', async () => {
    await renderApp('/apps', { scenario: 'no-apps', preferences: AUTO_OFF })

    expect(await screen.findByText(t('apps.list.empty'))).toBeDefined()
  })

  it('turns automatic refresh on from its settings', async () => {
    const user = await open()
    const toggle = screen.getByRole('switch', { name: t('apps.auto.toggle') })

    expect((toggle as HTMLInputElement).checked).toBe(false)
    await user.click(toggle)
    expect((toggle as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText(t('apps.facts.autoOn', { days: 2 }))).toBeDefined()
  })

  it('turns close-to-background mode on through the desktop host on Windows and macOS', async () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => false),
      setEnabled: vi.fn(async () => undefined)
    }
    const user = await open({
      system: 'windows',
      backgroundMode
    })
    const toggle = await screen.findByRole('switch', {
      name: t('apps.auto.backgroundToggle')
    })

    expect((toggle as HTMLInputElement).checked).toBe(false)
    await user.click(toggle)

    expect(backgroundMode.setEnabled).toHaveBeenCalledWith(true)
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(true))
  })

  it('turns the background-mode switch back when the desktop host refuses to save it', async () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => false),
      setEnabled: vi.fn(async () => {
        throw new Error('no tray')
      })
    }
    const user = await open({
      system: 'mac',
      backgroundMode
    })
    const toggle = await screen.findByRole('switch', {
      name: t('apps.auto.backgroundToggle')
    })

    await user.click(toggle)

    expect(backgroundMode.setEnabled).toHaveBeenCalledWith(true)
    await waitFor(() =>
      expect((toggle as HTMLInputElement).checked).toBe(false)
    )
  })

  it('turns open-at-login on through the desktop host and reflects the state it returns', async () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => false),
      setEnabled: vi.fn(async () => undefined),
      loginState: vi.fn(async () => 'off' as const),
      setLoginEnabled: vi.fn(async () => 'on' as const)
    }
    const user = await open({
      system: 'windows',
      backgroundMode
    })
    const toggle = await screen.findByRole('switch', {
      name: t('apps.auto.loginToggle')
    })

    expect((toggle as HTMLInputElement).checked).toBe(false)
    await user.click(toggle)

    expect(backgroundMode.setLoginEnabled).toHaveBeenCalledWith(true)
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(true))
  })

  it('explains when macOS still has to approve opening at login', async () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => true),
      setEnabled: vi.fn(async () => undefined),
      loginState: vi.fn(async () => 'approval-needed' as const),
      setLoginEnabled: vi.fn(async () => 'approval-needed' as const)
    }

    await open({
      system: 'mac',
      backgroundMode
    })

    expect(await screen.findByText(t('apps.auto.loginApproval'))).toBeDefined()
  })

  it('uses macOS signing guidance when opening at login is unavailable there', async () => {
    const backgroundMode = {
      isEnabled: vi.fn(async () => true),
      setEnabled: vi.fn(async () => undefined),
      loginState: vi.fn(async () => 'unavailable' as const),
      setLoginEnabled: vi.fn(async () => 'unavailable' as const)
    }

    await open({
      system: 'mac',
      backgroundMode
    })

    expect(
      await screen.findByText(t('apps.auto.loginUnavailableMac'))
    ).toBeDefined()
    expect(screen.queryByText(t('apps.auto.loginUnavailable'))).toBeNull()
  })

  it('does not offer close-to-background mode on Linux or in a plain browser', async () => {
    await open()

    expect(
      screen.queryByRole('switch', { name: t('apps.auto.backgroundToggle') })
    ).toBeNull()
  })

  it('refreshes apps Signet installed on another computer with a new profile, even one from an .ipa', async () => {
    const user = await open()
    const game = await rowOf('MyGame')

    expect(within(game).queryByText(t('apps.needsIpa'))).toBeNull()

    await user.click(
      within(game).getByRole('button', { name: t('apps.refresh') })
    )
    await waitFor(async () =>
      expect((await rowOf('MyGame')).textContent).toMatch(NEW_PROFILE_EXPIRY)
    )
    await user.click(
      within(await rowOf('StikDebug')).getByRole('button', {
        name: t('apps.refresh')
      })
    )
    await waitFor(async () =>
      expect((await rowOf('StikDebug')).textContent).toMatch(NEW_PROFILE_EXPIRY)
    )
  })

  it('says on the Apps page when a refresh fails, and why, until dismissed', async () => {
    const user = await open({ scenario: 'app-id-quota' })

    await user.click(
      within(await rowOf('CometPlayer')).getByRole('button', {
        name: t('apps.refresh')
      })
    )
    const reason = t('apps.failed.title', {
      reason: t('errors.apple.app_id_quota.title')
    })

    expect(await screen.findByText(reason)).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('apps.failed.dismiss') })
    )
    await waitFor(() => expect(screen.queryByText(reason)).toBeNull())
  })
})
