// The Preload page end to end: the whole app over the rpc memory transport, the fake Engine reading each app as
// it is added and installing the list in one run.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { AUTOMATIC_REFRESH_SECTION_ID } from '@ui/features/apps/constants.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'

type User = ReturnType<typeof userEvent.setup>

const list = () => screen.findByRole('list', { name: t('preload.list.title') })

const row = async (name: string) =>
  waitFor(async () => {
    const item = within(await list())
      .getAllByRole('listitem')
      .find((candidate) => candidate.textContent?.includes(name))
    if (!item) throw new Error(`no row for ${name}`)
    return item
  })

const addFromCatalog = async (user: User, name: string) =>
  user.click(
    within(await screen.findByRole('article', { name })).getByRole('button', {
      name: t('preload.catalog.add')
    })
  )

/** Types links into the link dialog in turn; every link but the last is refused, and the last is added. */
const addLink = async (user: User, ...urls: string[]) => {
  await user.click(
    await screen.findByRole('button', { name: t('preload.add.link') })
  )
  const dialog = await screen.findByRole('dialog')
  for (const url of urls) {
    const field = within(dialog).getByLabelText(t('preload.link.label'))
    await user.clear(field)
    await user.type(field, url)
    await user.click(
      within(dialog).getByRole('button', { name: t('preload.link.add') })
    )
  }
}

const installButton = () =>
  screen.getByRole('button', { name: /^Install( \d+ apps?)?$/ })

describe('the Preload page', () => {
  it('shows when a checksum-verified catalog store receives the certificate', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await addFromCatalog(user, 'AltStore Classic')

    await waitFor(async () =>
      expect((await row('AltStore Classic')).textContent).toContain(
        t('preload.row.certificate')
      )
    )
  })

  it('asks before sharing the certificate with a manually imported store', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addLink(user, 'https://example.com/AltStore.ipa')
    await row('AltStore')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const dialog = await screen.findByRole('dialog')

    expect(
      within(dialog).getByText(t('prompts.share.title', { app: 'AltStore' }))
    ).toBeDefined()
    expect(within(dialog).getByText(t('prompts.share.body'))).toBeDefined()
    expect(
      within(dialog).getByText(/server or companion service/)
    ).toBeDefined()

    await user.click(
      within(dialog).getByRole('button', {
        name: new RegExp(t('prompts.share.no'))
      })
    )

    expect(
      await screen.findByText(t('install.run.report.notShared'), undefined, {
        timeout: 10_000
      })
    ).toBeDefined()
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', {
            count: 1,
            app: 'AltStore'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
  }, 20_000)

  it('adds apps from the catalog, the file dialog and a link, each read by the Engine', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await addFromCatalog(user, 'StikDebug')
    await waitFor(async () =>
      expect(
        (await row('StikDebug')).querySelector('span[style*="url("]')
      ).not.toBeNull()
    )
    expect((await waitFor(() => row('StikDebug'))).textContent).toContain(
      t('preload.row.updates', { from: '3.1.15', to: '3.3.0' })
    )

    await user.click(
      await screen.findByRole('button', { name: t('preload.add.choose') })
    )
    await waitFor(async () =>
      expect((await row('MyGame')).textContent).toContain(t('preload.row.new'))
    )

    await user.click(
      await screen.findByRole('button', { name: t('preload.add.link') })
    )
    const dialog = await screen.findByRole('dialog')
    await user.type(
      within(dialog).getByLabelText(t('preload.link.label')),
      'http://example.com/Cool.ipa'
    )
    await user.click(
      within(dialog).getByRole('button', { name: t('preload.link.add') })
    )
    expect(
      await within(dialog).findByText(t('preload.link.httpsOnly'))
    ).toBeDefined()
    await user.keyboard('{Escape}')
    await addLink(user, 'https://example.com/Cool.ipa')
    await waitFor(async () =>
      expect((await row('Cool')).textContent).toContain(t('preload.row.new'))
    )

    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    expect(installButton().textContent).toContain(
      t('preload.install', { count: 3 })
    )
  }, 20_000)

  it('shows the access an IPA declares before installing it', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'SideStore')
    const item = await row('SideStore')

    await user.click(
      within(item).getByRole('button', {
        name: t('preload.access.title', { name: 'SideStore' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(t('preload.access.permission.localNetwork'))
    ).toBeDefined()
    expect(within(dialog).getByText('UIBackgroundModes')).toBeDefined()
    expect(within(dialog).getByText('NSAllowsArbitraryLoads')).toBeDefined()
    expect(within(dialog).getByText('get-task-allow')).toBeDefined()

    await user.click(
      within(dialog).getByRole('button', { name: t('preload.detail.close') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }, 20_000)

  it('shows Delta catalog details and its access declarations', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'Delta' })
      })
    )
    const details = await screen.findByRole('dialog')
    expect(
      within(details).getAllByText(/2\.0\.1 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(details).getByText('207.5 MB')).toBeDefined()
    expect(
      within(details).getByText(/home-screen emulation and DS GBA-slot/)
    ).toBeDefined()
    expect(
      within(details).getByText(/experimental Ask Lu assistant/)
    ).toBeDefined()
    expect(within(details).getByText(/may record chats/)).toBeDefined()
    expect(
      within(details).getByText(/no main Apple privacy manifest/)
    ).toBeDefined()
    expect(within(details).queryByText(t('preload.catalog.delta'))).toBeNull()

    await user.click(
      within(details).getByRole('button', { name: t('preload.detail.close') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await addFromCatalog(user, 'Delta')
    const item = await row('Delta')
    await user.click(
      within(item).getByRole('button', {
        name: t('preload.access.title', { name: 'Delta' })
      })
    )

    const access = await screen.findByRole('dialog')
    expect(
      within(access).getByText(t('preload.access.permission.microphone'))
    ).toBeDefined()
    expect(
      within(access).getByText(t('preload.access.permission.photoLibrary'))
    ).toBeDefined()
    expect(
      within(access).getByText(t('preload.access.permission.photoLibraryAdd'))
    ).toBeDefined()
    expect(
      within(access).getByText('com.apple.developer.declared-age-range')
    ).toBeDefined()
    expect(
      within(access).getByText('NSPrivacyCollectedDataTypePurchaseHistory')
    ).toBeDefined()
    expect(
      within(access).getByText(t('preload.access.noMainPrivacyManifest'))
    ).toBeDefined()
    expect(
      within(access).getByText(t('preload.access.noAtsExceptions'))
    ).toBeDefined()
    expect(
      within(access).getByText(t('preload.access.fileSharing'))
    ).toBeDefined()
  }, 20_000)

  it('shows privacy facts declared by a direct IPA file', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await user.click(
      await screen.findByRole('button', { name: t('preload.add.choose') })
    )
    const item = await row('MyGame')
    await user.click(
      within(item).getByRole('button', {
        name: t('preload.access.title', { name: 'MyGame' })
      })
    )

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(t('preload.access.permission.camera'))
    ).toBeDefined()
    expect(
      within(dialog).getByText(t('preload.access.permission.photoLibrary'))
    ).toBeDefined()
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.access.permission.camera')
      })
    )
    expect(
      within(dialog).getByText('Scan and import photos into your projects.')
    ).toBeDefined()
    expect(
      within(dialog).getByText(t('preload.access.fileSharing'))
    ).toBeDefined()
    expect(
      within(dialog).getByText('NSPrivacyAccessedAPICategoryFileTimestamp')
    ).toBeDefined()
    expect(
      within(dialog).getByText(t('preload.access.noAtsExceptions'))
    ).toBeDefined()
  }, 20_000)

  it('shares one plan query while a duplicate waits for customization', async () => {
    const user = userEvent.setup()
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await renderApp('/preload')
      await addFromCatalog(user, 'Feather')
      await row('Feather')

      await user.click(
        within(await row('Feather')).getByRole('button', {
          name: t('preload.duplicate.title', { name: 'Feather' })
        })
      )
      await screen.findByRole('dialog')
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(2)
      const duplicateWarnings = warnings.mock.calls.filter(
        ([message]) =>
          typeof message === 'string' && message.includes('Duplicate Queries')
      )
      expect(duplicateWarnings).toEqual([])
    } finally {
      warnings.mockRestore()
    }
  }, 15_000)

  it('duplicates an app as an editable copy with its own identity', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    await user.click(
      within(await row('Feather')).getByRole('button', {
        name: t('preload.duplicate.title', { name: 'Feather' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(t('preload.customize.copyBody'))
    ).toBeDefined()
    const nameField = within(dialog).getByLabelText(
      t('preload.customize.nameLabel')
    ) as HTMLInputElement
    const bundleField = within(dialog).getByLabelText(
      t('preload.customize.bundleLabel')
    ) as HTMLInputElement
    expect(nameField.value).toBe('Feather copy')
    expect(bundleField.value).toBe('com.example.feather.A1B2C3D4E5.copy')

    await user.clear(bundleField)
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    expect(
      await within(dialog).findByText(t('preload.customize.copyNeedsBundle'))
    ).toBeDefined()
    await user.type(bundleField, 'com.example.feather.A1B2C3D4E5.copy')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const copied = await row('Feather copy')
    expect(copied.textContent).toContain(t('preload.customize.customized'))
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    expect(installButton().textContent).toContain(
      t('preload.install', { count: 2 })
    )
  }, 20_000)

  it('cancelling a new copy removes it', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    await user.click(
      within(await row('Feather')).getByRole('button', {
        name: t('preload.duplicate.title', { name: 'Feather' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: t('prompts.cancel') })
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(async () =>
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(1)
    )
    expect(screen.queryByText('Feather copy')).toBeNull()
  }, 20_000)

  it('validates, keeps and resets a custom app name and bundle identity', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    const openOptions = async (name: string) => {
      const item = await row(name)
      await user.click(
        within(item).getByRole('button', {
          name: t('preload.customize.title', { name })
        })
      )
      return screen.findByRole('dialog')
    }
    let dialog = await openOptions('Feather')
    const nameField = within(dialog).getByLabelText(
      t('preload.customize.nameLabel')
    ) as HTMLInputElement
    const bundleField = within(dialog).getByLabelText(
      t('preload.customize.bundleLabel')
    ) as HTMLInputElement
    expect(nameField.placeholder).toBe('Feather')
    expect(bundleField.placeholder).toBe('com.example.feather.A1B2C3D4E5')

    await user.type(nameField, 'Feather Plus')
    await user.type(bundleField, 'not-a-bundle')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    expect(
      await within(dialog).findByText(t('preload.customize.invalidBundle'))
    ).toBeDefined()

    await user.clear(bundleField)
    await user.type(bundleField, 'dev.signet.featherplus')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    const customized = await row('Feather Plus')
    expect(customized.textContent).toContain(t('preload.customize.customized'))

    dialog = await openOptions('Feather Plus')
    expect(
      (
        within(dialog).getByLabelText(
          t('preload.customize.nameLabel')
        ) as HTMLInputElement
      ).value
    ).toBe('Feather Plus')
    expect(
      (
        within(dialog).getByLabelText(
          t('preload.customize.bundleLabel')
        ) as HTMLInputElement
      ).value
    ).toBe('dev.signet.featherplus')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.reset')
      })
    )
    expect(
      (
        within(dialog).getByLabelText(
          t('preload.customize.nameLabel')
        ) as HTMLInputElement
      ).value
    ).toBe('')
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    const restored = await row('Feather')
    expect(restored.textContent).not.toContain(
      t('preload.customize.customized')
    )

    dialog = await openOptions('Feather')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.nameLabel')),
      'Feather Plus'
    )
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'dev.signet.featherplus'
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    await row('Feather Plus')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    await user.click(installButton())
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', {
            count: 1,
            app: 'Feather Plus'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
  }, 20_000)

  it('removes optional extensions from the plan and keeps that choice while editing', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'TwinDesk')
    const original = await row('TwinDesk')
    expect(original.textContent).toContain(
      t('preload.row.appIds', { count: 3, extensions: 2 })
    )

    await user.click(
      within(original).getByRole('button', {
        name: t('preload.customize.title', { name: 'TwinDesk' })
      })
    )
    let dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('checkbox', {
        name: t('preload.customize.stripLabel')
      })
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )

    const stripped = await row('TwinDesk')
    await waitFor(() => {
      expect(stripped.textContent).toContain(t('preload.customize.stripped'))
      expect(stripped.textContent).toContain(
        t('preload.row.appIds', { count: 1, extensions: 0 })
      )
    })

    await user.click(
      within(stripped).getByRole('button', {
        name: t('preload.customize.title', { name: 'TwinDesk' })
      })
    )
    dialog = await screen.findByRole('dialog')
    expect(
      (
        within(dialog).getByRole('checkbox', {
          name: t('preload.customize.stripLabel')
        }) as HTMLInputElement
      ).checked
    ).toBe(true)
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.reset')
      })
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )

    const restored = await row('TwinDesk')
    await waitFor(() => {
      expect(restored.textContent).not.toContain(
        t('preload.customize.stripped')
      )
      expect(restored.textContent).toContain(
        t('preload.row.appIds', { count: 3, extensions: 2 })
      )
    })
  }, 20_000)

  it.each([
    ['Code', 1, 2],
    ['Reynard', 2, 3]
  ] as const)(
    'does not offer extension stripping for %s because it requires extensions',
    async (name, extensions, count) => {
      const user = userEvent.setup()
      await renderApp('/preload')
      await addFromCatalog(user, name)
      const added = await row(name)
      expect(added.textContent).toContain(
        t('preload.row.appIds', { count, extensions })
      )

      await user.click(
        within(added).getByRole('button', {
          name: t('preload.customize.title', { name })
        })
      )
      const dialog = await screen.findByRole('dialog')
      await within(dialog).findByText(t('preload.customize.stripRequiredHint'))
      expect(within(dialog).queryByRole('checkbox')).toBeNull()

      await user.click(
        within(dialog).getByRole('button', {
          name: t('preload.customize.save')
        })
      )
      const saved = await row(name)
      await waitFor(() => {
        expect(saved.textContent).not.toContain(t('preload.customize.stripped'))
        expect(saved.textContent).toContain(
          t('preload.row.appIds', { count, extensions })
        )
      })
    },
    20_000
  )

  it('refuses a bundle identifier another app in the list already uses', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await addFromCatalog(user, 'Delta')
    await row('Delta')

    const openOptions = async (name: string) => {
      await user.click(
        within(await row(name)).getByRole('button', {
          name: t('preload.customize.title', { name })
        })
      )
      return screen.findByRole('dialog')
    }
    const saveOptions = async (dialog: HTMLElement) =>
      user.click(
        within(dialog).getByRole('button', {
          name: t('preload.customize.save')
        })
      )
    let dialog = await openOptions('Feather')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'dev.signet.sharedcopy'
    )
    await saveOptions(dialog)
    await waitFor(() =>
      expect(within(document.body).queryByRole('dialog')).toBeNull()
    )

    dialog = await openOptions('Delta')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'dev.signet.sharedcopy'
    )
    await saveOptions(dialog)
    expect(
      await within(dialog).findByText(t('preload.customize.duplicateBundle'))
    ).toBeDefined()
  }, 20_000)

  it('refuses a bundle identifier another row’s extension already uses', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Reynard')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    await user.click(
      within(await row('Feather')).getByRole('button', {
        name: t('preload.customize.title', { name: 'Feather' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'com.example.reynard.A1B2C3D4E5.ext0'
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )

    expect(
      await within(dialog).findByText(t('preload.customize.duplicateBundle'))
    ).toBeDefined()
  }, 20_000)

  it('refuses a main identity whose extension would collide with another row', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    const customize = async (name: string, bundleId: string) => {
      await user.click(
        within(await row(name)).getByRole('button', {
          name: t('preload.customize.title', { name })
        })
      )
      const dialog = await screen.findByRole('dialog')
      await user.type(
        within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
        bundleId
      )
      await user.click(
        within(dialog).getByRole('button', {
          name: t('preload.customize.save')
        })
      )
      return dialog
    }

    const first = await customize('Feather', 'dev.collision.ext0')
    await waitFor(() => expect(first.isConnected).toBe(false))
    await addFromCatalog(user, 'Reynard')
    await row('Reynard')

    const second = await customize('Reynard', 'dev.collision')
    expect(
      await within(second).findByText(t('preload.customize.duplicateBundle'))
    ).toBeDefined()
  }, 20_000)

  it('blocks Install when a later row’s extension collides with a custom identity', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')

    await user.click(
      within(await row('Feather')).getByRole('button', {
        name: t('preload.customize.title', { name: 'Feather' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'com.example.reynard.A1B2C3D4E5.ext0'
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await addFromCatalog(user, 'Reynard')
    const reynard = await row('Reynard')
    await waitFor(() => {
      expect(reynard.textContent).toContain(
        t('preload.problem.duplicateIdentity')
      )
    })
    const feather = await row('Feather')
    expect(feather.textContent).toContain(
      t('preload.problem.duplicateIdentity')
    )
    expect(installButton().hasAttribute('disabled')).toBe(true)
  }, 20_000)

  it('blocks Install when a later row creates duplicate final bundle identities', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Delta')
    await row('Delta')

    await user.click(
      within(await row('Delta')).getByRole('button', {
        name: t('preload.customize.title', { name: 'Delta' })
      })
    )
    const dialog = await screen.findByRole('dialog')
    await user.type(
      within(dialog).getByLabelText(t('preload.customize.bundleLabel')),
      'com.example.ppsspp.A1B2C3D4E5'
    )
    await user.click(
      within(dialog).getByRole('button', {
        name: t('preload.customize.save')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await addFromCatalog(user, 'PPSSPP')
    const ppsspp = await row('PPSSPP')
    await waitFor(() => {
      expect(ppsspp.textContent).toContain(
        t('preload.problem.duplicateIdentity')
      )
    })
    const delta = await row('Delta')
    expect(delta.textContent).toContain(t('preload.problem.duplicateIdentity'))
    expect(installButton().hasAttribute('disabled')).toBe(true)
  }, 20_000)

  it('validates and accepts an optional SHA-256 for a direct link', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await user.click(
      await screen.findByRole('button', { name: t('preload.add.link') })
    )
    const dialog = await screen.findByRole('dialog')
    const url = within(dialog).getByLabelText(t('preload.link.label'))
    await user.type(url, 'https://example.com/%zz.ipa')
    await user.click(
      within(dialog).getByRole('button', { name: t('preload.link.add') })
    )
    expect(
      await within(dialog).findByText(t('preload.link.invalid'))
    ).toBeDefined()

    await user.clear(url)
    await user.type(url, 'https://example.com/Checked.ipa')
    const checksum = within(dialog).getByLabelText(
      t('preload.link.checksumLabel')
    )
    await user.type(checksum, 'abc123')
    await user.click(
      within(dialog).getByRole('button', { name: t('preload.link.add') })
    )
    expect(
      await within(dialog).findByText(t('preload.link.checksumInvalid'))
    ).toBeDefined()

    await user.clear(checksum)
    await user.type(checksum, 'A'.repeat(64))
    await user.click(
      within(dialog).getByRole('button', { name: t('preload.link.add') })
    )
    await waitFor(async () =>
      expect((await row('Checked')).textContent).toContain(
        t('preload.row.checksumVerified')
      )
    )
  })

  it('shows a direct link download as a real install step', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addLink(user, 'https://example.com/Cool.ipa')
    await row('Cool')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const steps = await screen.findByRole('list', { name: 'Cool' })
    await waitFor(() =>
      expect(steps.textContent).toContain(
        t('install.run.report.download', { size: '28 MB' })
      )
    )
  })

  it("says why an app can't be installed, and blocks Install until it is removed", async () => {
    const user = userEvent.setup()
    await renderApp('/preload')

    await addLink(user, 'https://example.com/Encrypted.ipa')
    const encrypted = await row('Encrypted')
    await waitFor(() =>
      expect(encrypted.textContent).toContain(
        t('errors.signer.encrypted_binary.title')
      )
    )
    expect(screen.getByText(t('preload.readiness.problems'))).toBeDefined()
    expect(installButton().hasAttribute('disabled')).toBe(true)

    await user.click(
      within(encrypted).getByRole('button', {
        name: t('preload.row.remove', { name: 'Encrypted.ipa' })
      })
    )
    expect(await screen.findByText(t('preload.list.empty'))).toBeDefined()
  })

  it('installs the list in one run, steps grouped by app, and starts empty after Done', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await user.click(
      await screen.findByRole('button', { name: t('preload.add.choose') })
    )
    await row('MyGame')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    const main = screen.getByRole('main')
    main.scrollTop = 180

    await user.click(installButton())
    // The whole run plays out first: on a busy machine that takes a few seconds.
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', {
            count: 2,
            app: 'Feather and MyGame'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
    expect(main.scrollTop).toBe(0)
    for (const group of [t('preload.run.shared'), 'Feather', 'MyGame'])
      expect(screen.getByRole('list', { name: group })).toBeDefined()
    expect(document.body.querySelector('span[style*="url("]')).not.toBeNull()

    await user.click(
      screen.getByRole('button', { name: t('install.done.done') })
    )
    expect(await screen.findByText(t('preload.list.empty'))).toBeDefined()
    // A whole run through the app: slow CI runners (Windows timers) need more than the default 5 s.
  }, 15_000)

  it('shows the precise remote-pairing failure and resumes at the pairing step', async () => {
    const user = userEvent.setup()
    await renderApp('/preload', { scenario: 'remote-pairing-fails' })
    await addFromCatalog(user, 'StikDebug')
    await row('StikDebug')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const box = await screen.findByRole('alert')
    expect(
      within(box).getByText(t('errors.device.remote_pairing_unavailable.title'))
    ).toBeDefined()
    expect(
      within(box).getByText(t('errors.device.remote_pairing_unavailable.body'))
    ).toBeDefined()
    expect(
      within(box).getByText(t('recovery.fix.reconnectDevice.how'))
    ).toBeDefined()

    await user.click(
      within(box).getAllByRole('button', { name: t('recovery.retry') })[0] ??
        box
    )
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', {
            count: 1,
            app: 'StikDebug'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
  }, 15_000)

  it('opens automatic refresh from a completed apps run and still clears Preload', async () => {
    const user = userEvent.setup()
    const { history } = await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await row('Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    await user.click(installButton())
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', {
            count: 1,
            app: 'Feather'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()

    await user.click(
      screen.getByRole('button', { name: t('install.done.manageAutomatic') })
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: t('nav.apps') })
    ).toBeDefined()
    expect(history.location.hash).toContain(AUTOMATIC_REFRESH_SECTION_ID)
    const automatic = document.getElementById(AUTOMATIC_REFRESH_SECTION_ID)
    expect(automatic?.textContent).toContain(t('apps.auto.body'))
    const installed = await screen.findByRole('list', {
      name: t('apps.list.title')
    })
    // The installed apps stay the page's primary content; the deep link scrolls to automatic refresh below them.
    expect(
      installed.compareDocumentPosition(automatic as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    await user.click(screen.getByRole('link', { name: t('nav.preload') }))
    expect(await screen.findByText(t('preload.list.empty'))).toBeDefined()
  }, 15_000)

  it('replaces the IPA of the app that failed inspection and starts the run again', async () => {
    const user = userEvent.setup()
    const engine = createFakeEngineClient({
      scenario: 'bad-ipa',
      delayMs: 0,
      appleDelayMs: 0
    })
    const installs = vi.spyOn(engine, 'installApps')
    const chooser = vi.spyOn(engine, 'chooseIpas')
    await renderApp('/preload', { engine })
    await addFromCatalog(user, 'Feather')
    await row('Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', {
        name: t('recovery.fix.chooseAnotherIpa.button')
      })
    )

    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', { count: 1, app: 'MyGame' })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
    expect(chooser).toHaveBeenCalledWith({
      multiple: false,
      title: t('recovery.choose-another-ipa')
    })
    expect(installs).toHaveBeenCalledTimes(2)
    expect(installs.mock.calls[1]?.[0].apps).toEqual([
      {
        kind: 'file',
        fileId: 'fake-file-mygame'
      }
    ])
  }, 20_000)

  it('imports the IPA an install could not get, keeping the approved version', async () => {
    const user = userEvent.setup()
    const engine = createFakeEngineClient({
      scenario: 'wrong-app',
      delayMs: 0,
      appleDelayMs: 0
    })
    const installs = vi.spyOn(engine, 'installApps')
    const chooser = vi.spyOn(engine, 'chooseIpas')
    await renderApp('/preload', { engine })
    await addFromCatalog(user, 'Feather')
    await row('Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', {
        name: t('recovery.fix.importIpa.button')
      })
    )

    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completed', { count: 1, app: 'MyGame' })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
    expect(chooser).toHaveBeenCalledWith({
      multiple: false,
      title: t('recovery.import-ipa')
    })
    expect(installs).toHaveBeenCalledTimes(2)
    expect(installs.mock.calls[1]?.[0].apps).toEqual([
      {
        kind: 'file',
        fileId: 'fake-file-mygame',
        version: '2.10.0'
      }
    ])
  }, 20_000)

  it('checks for a Signet update when recovery says this version may be too old', async () => {
    const user = userEvent.setup()
    const engine = createFakeEngineClient({
      scenario: 'source-gone',
      delayMs: 0,
      appleDelayMs: 0
    })
    const updates = createFixedUpdateSource()
    await renderApp('/preload', { engine, updates })
    await addFromCatalog(user, 'Feather')
    await row('Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', { name: t('recovery.update-signet') })
    )

    expect(updates.retries()).toBe(1)
  }, 20_000)

  it('returns to the editable app list when duplicate identities cannot be installed', async () => {
    const user = userEvent.setup()
    const engine = createFakeEngineClient({
      scenario: 'duplicate-ids',
      delayMs: 0,
      appleDelayMs: 0
    })
    await renderApp('/preload', { engine })
    await addFromCatalog(user, 'Feather')
    await row('Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(installButton())
    const box = await screen.findByRole('alert')
    await user.click(
      within(box).getByRole('button', { name: t('recovery.edit-apps') })
    )

    expect(await row('Feather')).toBeDefined()
    expect(await screen.findByText(t('preload.add.drop'))).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
  }, 20_000)

  it('tells the Install page that apps are being installed', async () => {
    const user = userEvent.setup()
    const { history } = await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )
    await user.click(installButton())

    history.push('/install')
    expect(await screen.findByText(t('preload.elsewhere.apps'))).toBeDefined()
  }, 20_000)

  it('signs and saves an app instead of installing it, in the folder the host asks for', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await addFromCatalog(user, 'Feather')
    await user.click(
      await screen.findByRole('button', { name: t('preload.add.choose') })
    )
    const game = await row('MyGame')
    await waitFor(() =>
      expect(installButton().hasAttribute('disabled')).toBe(false)
    )

    await user.click(
      within(game).getByRole('checkbox', {
        name: t('preload.row.saveInsteadOne', { name: 'MyGame' })
      })
    )
    expect(
      screen.getByText(t('preload.installAndSave', { install: 1, save: 1 }))
    ).toBeDefined()

    await user.click(installButton())
    const steps = await screen.findByRole('list', { name: 'MyGame' })
    await waitFor(() =>
      expect(steps.textContent).toContain(t('install.steps.save'))
    )
    expect(steps.textContent).not.toContain(t('install.steps.install'))
    expect(screen.getByRole('list', { name: 'Feather' }).textContent).toContain(
      t('install.steps.install')
    )
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completedMixed', { count: 2 })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
    expect(screen.getByText(t('preload.done.openMixed'))).toBeDefined()
    expect(
      screen.getByRole('button', { name: t('install.done.manageAutomatic') })
    ).toBeDefined()
  }, 15_000)

  it('says Sign and save when every app is saved', async () => {
    const user = userEvent.setup()
    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', { name: t('preload.add.choose') })
    )
    const game = await row('MyGame')

    await user.click(
      within(game).getByRole('checkbox', {
        name: t('preload.row.saveInsteadOne', { name: 'MyGame' })
      })
    )

    const signAndSave = await screen.findByRole('button', {
      name: t('preload.signAndSave', { count: 1 })
    })
    await user.click(signAndSave)
    expect(
      await screen.findByRole(
        'heading',
        {
          level: 1,
          name: t('preload.run.title.completedSaved', {
            count: 1,
            app: 'MyGame'
          })
        },
        { timeout: 10_000 }
      )
    ).toBeDefined()
    const outcome = screen.getByRole('status')
    expect(outcome.textContent).toContain(
      t('preload.done.openSaved', { count: 1 })
    )
    expect(outcome.textContent).not.toContain(t('preload.done.open'))
    expect(
      screen.queryByRole('button', {
        name: t('install.done.manageAutomatic')
      })
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: t('install.done.validation') })
    ).toBeNull()
  }, 15_000)
})
