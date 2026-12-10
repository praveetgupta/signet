import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { UpdateSource, UpdateState } from '@signet/rpc'
import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { createFakeEngine } from '@ui/services/engine/fake/fake-engine.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'

const NEXT = '0.1.0-alpha.99'
const RELEASE = `https://github.com/praveetgupta/signet/releases/tag/v${NEXT}`
const FILE = `Signet-${NEXT}-win-x64.msi`
const FILE_URL = `https://github.com/praveetgupta/signet/releases/download/v${NEXT}/${FILE}`

const renderWith = (state: UpdateState) => {
  const updates = createFixedUpdateSource(state)

  return renderApp('/install', { updates }).then((app) => ({
    ...app,
    updates
  }))
}

/** An updater whose state the test can move, as the host would. */
const controllableUpdates = (initial: UpdateState) => {
  let state = initial
  const listeners = new Set<(state: UpdateState) => void>()
  const updates: UpdateSource = {
    current: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    retry: () => {}
  }
  const set = (next: UpdateState) => {
    state = next
    for (const listener of [...listeners]) listener(next)
  }

  return { updates, set }
}

const sidebar = () =>
  screen.queryByRole('navigation', { name: t('shell.navigation') })

describe('UpdateGate', () => {
  it('keeps the app behind the update screen while the new version downloads', async () => {
    await renderWith({
      phase: 'downloading',
      version: NEXT,
      transferred: 25_000_000,
      total: 100_000_000,
      bytesPerSecond: 5_000_000
    })

    expect(
      await screen.findByRole('main', { name: t('updates.screen.label') })
    ).toBeDefined()
    expect(
      screen.getByText(t('updates.downloading.body', { version: NEXT }))
    ).toBeDefined()
    expect(
      screen
        .getByRole('progressbar', { name: t('updates.downloading.title') })
        .getAttribute('aria-valuenow')
    ).toBe('25')
    expect(sidebar()).toBeNull()
  })

  it('says it is checking only once the check takes a moment', async () => {
    await renderWith({ phase: 'checking' })

    expect(screen.queryByText(t('updates.checking.title'))).toBeNull()
    expect(await screen.findByText(t('updates.checking.title'))).toBeDefined()
    expect(sidebar()).toBeNull()
  })

  it('on an Apple silicon Mac running the Intel build, says so and opens the Apple silicon download', async () => {
    const user = userEvent.setup()
    const url = 'https://github.com/praveetgupta/signet/releases/latest'
    const { links } = await renderWith({
      phase: 'idle',
      nativeBuild: { url }
    })

    const dialog = await screen.findByRole('alertdialog', {
      name: t('updates.nativeBuild.title')
    })
    expect(dialog.textContent).toContain(t('updates.nativeBuild.body'))
    expect(sidebar()).not.toBeNull()
    await user.click(
      screen.getByRole('button', { name: t('updates.nativeBuild.download') })
    )
    expect(links.opened).toEqual([url])
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('asks the Engine nothing while it checks: no devices, no Apple IDs', async () => {
    const fake = createFakeEngine({ delayMs: 0, appleDelayMs: 0 })
    const watchDevices = vi.fn(fake.watchDevices)
    const listAccounts = vi.fn(fake.listAccounts)
    const engine = createFakeEngineClient({
      delayMs: 0,
      appleDelayMs: 0,
      overrides: { watchDevices, listAccounts }
    })
    await renderApp('/install', {
      engine,
      updates: createFixedUpdateSource({ phase: 'checking' })
    })

    expect(await screen.findByText(t('updates.checking.title'))).toBeDefined()
    expect(watchDevices).not.toHaveBeenCalled()
    expect(listAccounts).not.toHaveBeenCalled()
  })

  it('after a failed update: tries again, opens the release page, or goes on with this version', async () => {
    const user = userEvent.setup()
    const { updates, links } = await renderWith({
      phase: 'failed',
      version: NEXT,
      reason: 'net::ERR_CONNECTION_RESET',
      url: RELEASE
    })

    expect(await screen.findByText('net::ERR_CONNECTION_RESET')).toBeDefined()
    await user.click(
      screen.getByRole('button', { name: t('updates.failed.retry') })
    )
    expect(updates.retries()).toBe(1)
    await user.click(
      screen.getByRole('button', { name: t('updates.failed.releasePage') })
    )
    expect(links.opened).toEqual([RELEASE])

    await user.click(
      screen.getByRole('button', { name: t('updates.failed.skip') })
    )
    await waitFor(() => expect(sidebar()).not.toBeNull())
  })

  it('lets a copy that cannot update itself download the new file', async () => {
    const user = userEvent.setup()
    const { links } = await renderWith({
      phase: 'manual',
      version: NEXT,
      packageType: 'msi',
      fileName: FILE,
      url: FILE_URL
    })

    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toContain(
      t('updates.manual.body', { package: 'msi' })
    )
    expect(dialog.textContent).toContain(FILE)
    expect(sidebar()).not.toBeNull()

    await user.click(
      screen.getByRole('button', {
        name: t('updates.manual.download', { version: NEXT })
      })
    )
    expect(links.opened).toEqual([FILE_URL])
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('shows the new-version note again when an explicit check follows Later', async () => {
    const user = userEvent.setup()
    const manual: UpdateState = {
      phase: 'manual',
      version: NEXT,
      packageType: 'deb',
      url: RELEASE
    }
    const { updates, set } = controllableUpdates(manual)
    await renderApp('/install', { updates })

    await user.click(
      await screen.findByRole('button', { name: t('updates.manual.later') })
    )
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())

    set({ phase: 'checking' })
    expect(
      await screen.findByRole('main', { name: t('updates.screen.label') })
    ).toBeDefined()
    set(manual)

    expect(await screen.findByRole('alertdialog')).toBeDefined()
  })
})
