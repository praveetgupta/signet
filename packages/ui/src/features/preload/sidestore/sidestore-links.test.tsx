// SideStore's links from Signet: a source you added goes to SideStore by a QR code (one at a time with Add all),
// and an app from a source can be installed by SideStore itself, the version picked; built-in sources have none.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { ErrorCode, SignetError } from '@signet/kernel'
import { t } from '@ui/__tests__/test-i18n.ts'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'

type User = ReturnType<typeof userEvent.setup>

const sourceRow = (name: string) =>
  waitFor(() => {
    const item = within(
      screen.getByRole('list', { name: t('preload.sources.list') })
    )
      .getAllByRole('listitem')
      .find((candidate) => candidate.textContent?.includes(name))

    if (!item) throw new Error(`no source ${name}`)

    return item
  })

/** Adds the source at `url` from the Sources tab. */
const addSource = async (user: User, url: string) => {
  await user.click(
    screen.getByRole('button', { name: t('preload.sources.add') })
  )

  const dialog = await screen.findByRole('dialog')
  const field = within(dialog).getByRole('textbox')

  await user.clear(field)
  await user.type(field, url)
  await user.click(
    within(dialog).getByRole('button', { name: t('preload.addSource.check') })
  )
  await user.click(
    await within(dialog).findByRole('button', {
      name: t('preload.addSource.confirm')
    })
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

const openSources = async () => {
  const user = userEvent.setup()

  await renderApp('/preload')
  await screen.findByRole('article', { name: 'StikDebug' })
  await user.click(
    screen.getByRole('tab', {
      name: new RegExp(`^${t('preload.tabs.sources')}`)
    })
  )

  return user
}

describe('SideStore links', () => {
  it('adds a source you added to SideStore by its code, and offers none for the built-in ones', async () => {
    const user = await openSources()

    expect(
      within(await sourceRow('SideStore')).queryByRole('button', {
        name: t('sidestore.addSource')
      })
    ).toBeNull()

    await addSource(user, 'https://example.com/apps.json')
    await user.click(
      within(await sourceRow('Example Community Repo')).getByRole('button', {
        name: t('sidestore.addSource')
      })
    )

    const dialog = await screen.findByRole('dialog')

    expect(
      within(dialog).getByRole('img', { name: t('sidestore.qrLabel') })
    ).toBeDefined()
    expect(
      within(dialog).getByText(
        'sidestore://source?url=https%3A%2F%2Fexample.com%2Fapps.json'
      )
    ).toBeDefined()
  })

  it('goes through every source you added with Add all, one code after another', async () => {
    const user = await openSources()

    await addSource(user, 'https://example.com/apps.json')
    await addSource(user, 'https://example.org/more.json')
    await user.click(
      screen.getByRole('button', { name: t('sidestore.addAll') })
    )

    const dialog = await screen.findByRole('dialog')

    expect(
      within(dialog).getByText(t('sidestore.step', { at: 1, count: 2 }))
    ).toBeDefined()
    await user.click(
      within(dialog).getByRole('button', { name: t('sidestore.next') })
    )
    expect(
      within(dialog).getByText(
        'sidestore://source?url=https%3A%2F%2Fexample.org%2Fmore.json'
      )
    ).toBeDefined()
  })

  it('installs an app with SideStore from its details, in the version picked, and goes back', async () => {
    const user = await openSources()

    await addSource(user, 'https://example.com/apps.json')
    await user.click(
      screen.getByRole('tab', {
        name: new RegExp(`^${t('preload.tabs.apps')}`)
      })
    )
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'PixelPlay' })
      })
    )

    const details = await screen.findByRole('dialog')

    expect(
      within(details).getByText(t('preload.detail.downloadSource'))
    ).toBeDefined()
    expect(within(details).getByText('example.com')).toBeDefined()
    await user.click(
      within(details).getByRole('button', {
        name: new RegExp(t('preload.detail.version'))
      })
    )
    await user.click(await screen.findByRole('option', { name: '2.0.4' }))
    await user.click(
      within(details).getByRole('button', { name: t('sidestore.install') })
    )

    expect(
      await within(details).findByText(/^sidestore:\/\/install\?url=.*2\.0\.4/)
    ).toBeDefined()
    await user.click(
      within(details).getByRole('button', { name: t('sidestore.back') })
    )
    expect(
      within(details).getByRole('button', { name: t('preload.detail.add') })
    ).toBeDefined()
  })

  it('opens a catalog app from its card, with its releases, and installs it with SideStore; not SideStore itself', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'StikDebug' })
      })
    )

    const details = await screen.findByRole('dialog')

    expect(within(details).getByText(t('preload.detail.license'))).toBeDefined()
    expect(within(details).getByText('AGPL-3.0')).toBeDefined()
    await user.click(
      await within(details).findByRole('button', {
        name: t('sidestore.install')
      })
    )
    expect(
      await within(details).findByText(
        /^sidestore:\/\/install\?url=https%3A%2F%2Fexample\.com%2Fstikdebug%2Fstable/
      )
    ).toBeDefined()
    await user.click(
      within(details).getByRole('button', { name: t('sidestore.done') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'SideStore' })
      })
    )

    const sideStore = await screen.findByRole('dialog')

    await within(sideStore).findByRole('button', {
      name: t('preload.detail.close')
    })
    expect(
      within(sideStore).queryByRole('button', { name: t('sidestore.install') })
    ).toBeNull()
  })

  it('does not offer a zipped archive to SideStore, which expects an IPA', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'Bitwarden Authenticator' })
      })
    )

    const details = await screen.findByRole('dialog')

    await within(details).findByRole('button', {
      name: t('preload.detail.add')
    })
    expect(
      within(details).queryByRole('button', { name: t('sidestore.install') })
    ).toBeNull()
  })

  it('shows fuller privacy details for a curated app instead of only its card copy', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'TwinDesk' })
      })
    )

    const details = await screen.findByRole('dialog')

    expect(
      within(details).getByText(/TwinDesk is designed to work locally\./)
    ).toBeDefined()
    expect(
      within(details).queryByText(t('preload.catalog.twindesk'))
    ).toBeNull()

    await user.click(
      within(details).getByRole('button', { name: t('preload.detail.close') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'iTorrent' })
      })
    )

    const torrent = await screen.findByRole('dialog')

    expect(
      within(torrent).getByText(/always active, with no in-app opt-out/)
    ).toBeDefined()
    expect(
      within(torrent).queryByText(t('preload.catalog.itorrent'))
    ).toBeNull()

    await user.click(
      within(torrent).getByRole('button', { name: t('preload.detail.close') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'Open Screen Sharing' })
      })
    )

    const screenSharing = await screen.findByRole('dialog')

    expect(
      within(screenSharing).getByText(/privacy manifest states/)
    ).toBeDefined()
    expect(
      within(screenSharing).queryByText(t('preload.catalog.openscreensharing'))
    ).toBeNull()

    await user.click(
      within(screenSharing).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'LinuxRunner' })
      })
    )

    const linuxRunner = await screen.findByRole('dialog')

    expect(
      within(linuxRunner).getByText(
        /Bluetooth serial devices and the local network/
      )
    ).toBeDefined()
    expect(
      within(linuxRunner).getByText(
        /contacts GitHub at most once a day unless disabled/
      )
    ).toBeDefined()
    expect(
      within(linuxRunner).queryByText(t('preload.catalog.linuxrunner'))
    ).toBeNull()

    await user.click(
      within(linuxRunner).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'RetroArch' })
      })
    )

    const retroArch = await screen.findByRole('dialog')

    expect(
      within(retroArch).getAllByText(/1\.22\.2 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(retroArch).queryByText(/\burl\b/i)).toBeNull()
    expect(within(retroArch).getByText('461 MB')).toBeDefined()
    expect(within(retroArch).getByText('buildbot.libretro.com')).toBeDefined()
    expect(within(retroArch).getByText(/fewer cores and no JIT/)).toBeDefined()
    expect(
      within(retroArch).getByText(/no Apple privacy manifest/)
    ).toBeDefined()
    expect(
      within(retroArch).queryByText(t('preload.catalog.retroarch'))
    ).toBeNull()

    await user.click(
      within(retroArch).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'Provenance' })
      })
    )

    const provenance = await screen.findByRole('dialog')

    expect(
      within(provenance).getAllByText(/3\.3\.0 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(provenance).getByText('1,076.4 MB')).toBeDefined()
    expect(within(provenance).getByText(/1\.1 GB/)).toBeDefined()
    expect(
      within(provenance).getByText(/three optional extensions/)
    ).toBeDefined()
    expect(
      within(provenance).getByText(/Sentry crash\/performance reporting/)
    ).toBeDefined()
    expect(
      within(provenance).getByText(/commercial use of its name and logo/)
    ).toBeDefined()
    expect(
      within(provenance).queryByText(t('preload.catalog.provenance'))
    ).toBeNull()

    await user.click(
      within(provenance).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'DolphiniOS' })
      })
    )

    const dolphinios = await screen.findByRole('dialog')

    expect(
      (await within(dolphinios).findAllByText(/v5\.0\.0b6/)).length
    ).toBeGreaterThan(0)
    expect(await within(dolphinios).findByText('18 MB')).toBeDefined()
    expect(within(dolphinios).getByText(/official beta/)).toBeDefined()
    expect(within(dolphinios).getByText(/too slow without JIT/)).toBeDefined()
    expect(
      within(dolphinios).getByText(/identifiers for games being played/)
    ).toBeDefined()
    expect(
      within(dolphinios).getByText(/no Apple privacy manifest/)
    ).toBeDefined()
    expect(
      within(dolphinios).queryByText(t('preload.catalog.dolphinios'))
    ).toBeNull()

    await user.click(
      within(dolphinios).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'XeniOS' })
      })
    )

    const xenios = await screen.findByRole('dialog')

    expect(
      within(xenios).getAllByText(/2\.3\.5 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(xenios).getByText('41.1 MB')).toBeDefined()
    expect(within(xenios).getByText(/requires iOS\/iPadOS 26/)).toBeDefined()
    expect(within(xenios).getByText(/universal\.js/)).toBeDefined()
    expect(
      within(xenios).getByText(/optional crash\/performance diagnostics/)
    ).toBeDefined()
    expect(
      within(xenios).getByText(/device IP address and a profile ID/)
    ).toBeDefined()
    expect(
      within(xenios).getByText(/Compatibility reports are public/)
    ).toBeDefined()
    expect(within(xenios).getByText(/no Apple privacy manifest/)).toBeDefined()
    expect(within(xenios).queryByText(t('preload.catalog.xenios'))).toBeNull()

    await user.click(
      within(xenios).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'ARMSX2' })
      })
    )

    const armsx2 = await screen.findByRole('dialog')

    expect(
      within(armsx2).getAllByText(/iOSv2\.6\.1 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(armsx2).getByText('41.4 MB')).toBeDefined()
    expect(within(armsx2).getByText(/iOS\/iPadOS 17\.4/)).toBeDefined()
    expect(within(armsx2).getByText(/BIOS dumped from a PS2/)).toBeDefined()
    expect(within(armsx2).getByText(/too slow to enjoy/)).toBeDefined()
    expect(
      within(armsx2).getByText(/automatically download cover art/)
    ).toBeDefined()
    expect(
      within(armsx2).getByText(/RetroAchievements sign-in is optional/)
    ).toBeDefined()
    expect(within(armsx2).getByText(/no Apple privacy manifest/)).toBeDefined()
    expect(within(armsx2).queryByText(t('preload.catalog.armsx2'))).toBeNull()

    await user.click(
      within(armsx2).getByRole('button', {
        name: t('preload.detail.close')
      })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(
      screen.getByRole('button', {
        name: t('preload.browse.details', { name: 'Tsumiru' })
      })
    )

    const tsumiru = await screen.findByRole('dialog')

    expect(
      within(tsumiru).getAllByText(/v1\.7\.0 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(tsumiru).getByText('17.5 MB')).toBeDefined()
    expect(within(tsumiru).getByText(/server you run or trust/)).toBeDefined()
    expect(
      within(tsumiru).getByText(/checks GitHub for Tsumiru updates on launch/)
    ).toBeDefined()
    expect(
      within(tsumiru).getByText(/Suggestions are shown by default/)
    ).toBeDefined()
    expect(
      within(tsumiru).getByText(
        /Eighteen bundled Flutter\/plugin privacy manifests/
      )
    ).toBeDefined()
    expect(within(tsumiru).queryByText(t('preload.catalog.tsumiru'))).toBeNull()
  })

  it('shows Play size, JIT, local-network and metadata disclosures', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'Play!' })
      })
    )

    const play = await screen.findByRole('dialog')

    expect(
      within(play).getAllByText(/0\.72 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(play).getByText('3.6 MB')).toBeDefined()
    expect(within(play).getByText(/iOS\/iPadOS 12\.2/)).toBeDefined()
    expect(within(play).getByText(/JIT is required in practice/)).toBeDefined()
    expect(
      within(play).getByText(/use the local network to find AltServer/)
    ).toBeDefined()
    expect(within(play).getByText(/contact TheGamesDB/)).toBeDefined()
    expect(within(play).getByText(/no Apple privacy manifest/)).toBeDefined()
    expect(within(play).queryByText(t('preload.catalog.play'))).toBeNull()
  })

  it('shows AltStore Classic server, App ID and privacy disclosures', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'AltStore Classic' })
      })
    )

    const altstore = await screen.findByRole('dialog')

    expect(
      within(altstore).getAllByText(/2\.3\.4 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(altstore).getByText('40.6 MB')).toBeDefined()
    expect(within(altstore).getByText(/separate AltServer/)).toBeDefined()
    expect(within(altstore).getByText(/two App IDs/)).toBeDefined()
    expect(
      within(altstore).getByText(/encrypted copy of the signing certificate/)
    ).toBeDefined()
    expect(
      within(altstore).getByText(/push notifications and Siri/)
    ).toBeDefined()
    expect(within(altstore).getByText(/TelemetryDeck/)).toBeDefined()
    expect(
      within(altstore).getByText(/does not imply endorsement/)
    ).toBeDefined()
    expect(
      within(altstore).queryByText(t('preload.catalog.altstoreClassic'))
    ).toBeNull()
  })

  it('shows iSH age, network and App ID disclosures', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'iSH' })
      })
    )

    const ish = await screen.findByRole('dialog')

    expect(
      within(ish).getAllByText(/1\.3\.2 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(ish).getByText('4.2 MB')).toBeDefined()
    expect(within(ish).getByText(/reviewed 1\.3\.2/)).toBeDefined()
    expect(within(ish).getByText(/Alpine 3\.14/)).toBeDefined()
    expect(within(ish).getByText(/two App IDs/)).toBeDefined()
    expect(within(ish).getByText(/unencrypted HTTP/)).toBeDefined()
    expect(within(ish).getByText(/captive\.apple\.com/)).toBeDefined()
    expect(within(ish).getByText(/no Apple privacy manifest/)).toBeDefined()
    expect(within(ish).queryByText(t('preload.catalog.ish'))).toBeNull()
  })

  it('shows Andarium size, JIT, memory and network disclosures', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'Andarium' })
      })
    )

    const andarium = await screen.findByRole('dialog')

    expect(
      within(andarium).getAllByText(/andarium-1\.2 \(latest\)/).length
    ).toBeGreaterThan(0)
    expect(within(andarium).getByText('1,269.2 MB')).toBeDefined()
    expect(within(andarium).getByText(/requires iOS\/iPadOS 26/)).toBeDefined()
    expect(within(andarium).getByText(/JIT is optional/)).toBeDefined()
    expect(
      within(andarium).getByText(/without Increased Memory Limit/)
    ).toBeDefined()
    expect(within(andarium).getByText(/TCP 5555/)).toBeDefined()
    expect(
      within(andarium).getByText(/privacy manifests declare no tracking/)
    ).toBeDefined()
    expect(
      within(andarium).queryByText(t('preload.catalog.andarium'))
    ).toBeNull()
  })

  it('adds a catalog app on the channel picked in its details', async () => {
    const user = userEvent.setup()

    await renderApp('/preload')
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'SideStore' })
      })
    )

    const details = await screen.findByRole('dialog')

    await user.click(
      await within(details).findByRole('button', {
        name: new RegExp(t('preload.detail.version'))
      })
    )
    await user.click(
      await screen.findByRole('option', {
        name: `Nightly · nightly-20261018`
      })
    )
    await user.click(
      within(details).getByRole('button', { name: t('preload.detail.add') })
    )

    expect(
      await within(details).findByText(t('preload.detail.inList'))
    ).toBeDefined()
    await user.click(
      within(details).getByRole('button', { name: t('preload.detail.close') })
    )

    const list = await screen.findByRole('list', {
      name: t('preload.list.title')
    })
    expect(await within(list).findByText('nightly-20261018')).toBeDefined()
    expect(
      within(list).getByText(
        t('preload.row.fromCatalog', {
          channel: t('install.channel.nightly')
        })
      )
    ).toBeDefined()
  })

  it('says when GitHub is limiting catalog release lookups', async () => {
    const user = userEvent.setup()
    const engine = createFakeEngineClient({
      overrides: {
        catalogReleases: async () => {
          throw new SignetError(ErrorCode.GithubRateLimited)
        }
      }
    })

    await renderApp('/preload', { engine })
    await user.click(
      await screen.findByRole('button', {
        name: t('preload.browse.details', { name: 'SideStore' })
      })
    )

    const details = await screen.findByRole('dialog')

    expect(
      within(details).getByText(t('errors.catalog.rate_limited.title'))
    ).toBeDefined()
    expect(
      within(details).getByText(t('errors.catalog.rate_limited.body'))
    ).toBeDefined()
  })
})
