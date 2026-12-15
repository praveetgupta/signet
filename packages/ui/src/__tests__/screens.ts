// Screens for the browser tests: the whole app in a language and colour mode, the signals that a screen has
// settled (language-neutral, so one check serves every locale), and the checks run on what it shows.
import { waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { expect } from 'vitest'

import { compact } from '@signet/kernel'
import type { UpdateState } from '@signet/rpc'
import { renderApp } from '@ui/__tests__/test-services.tsx'
import {
  RELEASE_NOTES,
  WHATS_NEW_SEEN_KEY
} from '@ui/features/whats-new/constants.ts'
import type { LanguageId } from '@ui/i18n/languages/types.ts'
import type { FakeScenarioId } from '@ui/services/engine/fake/types.ts'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'
import { GuideKey } from '@ui/state/guide/constants.ts'

export type ScreenOptions = {
  readonly language?: LanguageId
  readonly mode?: 'light' | 'dark'
  readonly scenario?: FakeScenarioId
  readonly appVersion?: string
}

const [LATEST, PREVIOUS] = RELEASE_NOTES

const all = (selector: string) => document.querySelectorAll(selector)

/** The app at `path`, in `language` and `mode`, once the top bar has read the device and the Apple ID. */
export const renderScreen = async (
  path: string,
  { language = 'en', mode = 'light', scenario, appVersion }: ScreenOptions = {}
) => {
  const rendered = await renderApp(
    path,
    compact({
      scenario,
      appVersion,
      preferences: { language, 'theme.mode': mode }
    })
  )
  await waitFor(() =>
    expect(all('header [data-tone="ready"]').length).toBeGreaterThanOrEqual(2)
  )
  return rendered
}

/** The setup guide open at `step`, once its checks have answered (no mark still waiting). */
export const renderGuide = async (
  step: string,
  { language = 'en', mode = 'light', scenario }: ScreenOptions = {}
) => {
  await renderApp(
    '/install',
    compact({
      scenario,
      preferences: {
        language,
        'theme.mode': mode,
        [GuideKey.status]: 'open',
        [GuideKey.step]: step,
        [GuideKey.done]: '["welcome"]'
      }
    })
  )
  await waitFor(() => {
    expect(all('main h1')).toHaveLength(1)
    const marks = [...all('main li > span[aria-hidden="true"]')]
    expect(marks.every((mark) => mark.textContent !== '…')).toBe(true)
  })
}

/** Install after Finish later: the banner to continue the guide above the page. */
export const renderGuideBanner = async (options: ScreenOptions = {}) => {
  const { language = 'en', mode = 'light' } = options
  await renderApp(
    '/install',
    compact({
      preferences: {
        language,
        'theme.mode': mode,
        [GuideKey.status]: 'later',
        [GuideKey.done]: '["welcome","computer"]'
      }
    })
  )
  await planShown()
}

/** Settings with the tour at `stop`: Show me around, then Next until there. */
export const renderTour = async (stop: number, options: ScreenOptions = {}) => {
  await renderScreen('/settings', options)
  const press = async (selector: string) => {
    const button = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(selector)
      expect(found).not.toBeNull()
      return found
    })
    button?.click()
  }
  await press('[data-tour-action="start"]')
  for (let index = 0; index < stop; index++)
    await press('[data-tour-action="next"]')
  await waitFor(() =>
    expect(all('[role="dialog"] [data-tour-action="back"]')).toHaveLength(1)
  )
}

/** The update screen (or, for a copy that can't update itself, the app with its note) in `state`. */
export const renderUpdateScreen = async (
  state: UpdateState,
  { language = 'en', mode = 'light' }: ScreenOptions = {}
) => {
  const rendered = await renderApp(
    '/install',
    compact({
      updates: createFixedUpdateSource(state),
      appVersion: PREVIOUS?.version,
      preferences: { language, 'theme.mode': mode }
    })
  )
  await waitFor(() =>
    expect(
      all('main[aria-label] h1, [role="alertdialog"] h2').length
    ).toBeGreaterThanOrEqual(1)
  )
  return rendered
}

/** The app just updated to the latest version, with What's new open over Install. */
export const renderWhatsNew = async ({
  language = 'en',
  mode = 'light'
}: ScreenOptions = {}) => {
  await renderApp(
    '/install',
    compact({
      appVersion: LATEST?.version,
      preferences: {
        language,
        'theme.mode': mode,
        [WHATS_NEW_SEEN_KEY]: PREVIOUS?.version ?? ''
      }
    })
  )
  await waitFor(() =>
    expect(all('[role="dialog"] li')).toHaveLength(LATEST?.items.length ?? 0)
  )
}

/** Every version's notes, the latest one running. */
export const renderChangelog = async ({
  language = 'en',
  mode = 'light'
}: ScreenOptions = {}) => {
  await renderApp(
    '/whats-new',
    compact({
      appVersion: LATEST?.version,
      preferences: { language, 'theme.mode': mode }
    })
  )
  await waitFor(() =>
    expect(all('main article')).toHaveLength(RELEASE_NOTES.length)
  )
}

/** Settings › Anisette servers lists the servers. */
export const anisetteShown = () =>
  waitFor(() => expect(all('main ul li').length).toBeGreaterThanOrEqual(4))

/** Devices with macOS's Local Network refusal noted (its button opens the settings). */
export const localNetworkNoticeShown = () =>
  waitFor(() =>
    expect(all('main [role="status"] button').length).toBeGreaterThanOrEqual(1)
  )

/** The Install page has the Engine's plan (App IDs, free apps, certificate, team). */
export const planShown = () =>
  waitFor(() => expect(all('main dl dd').length).toBeGreaterThanOrEqual(4))

/** Presses Install, the page's primary button, once it can be pressed. */
export const pressInstall = async () => {
  const install = await waitFor(() => {
    const button = document.querySelector(
      'main .button--primary:not([disabled])'
    )
    if (!(button instanceof HTMLElement)) throw new Error('no Install yet')
    return button
  })
  install.click()
}

/** Fills the Preload list (StikDebug from the catalog, a chosen file) and waits until both are read. */
export const fillPreload = async () => {
  const add = await waitFor(() => {
    // A card's Add (a HeroUI button); its name is a plain button that opens the details.
    const button = document.querySelector('main article button.button')
    if (!(button instanceof HTMLElement)) throw new Error('no catalog yet')
    return button
  })
  add.click()
  // Choose files…, the drop zone's first button, the first in the Add apps tab.
  const choose = document.querySelector('main [role="tabpanel"] button')
  if (choose instanceof HTMLElement) choose.click()
  await waitFor(() => {
    expect(all('main ul li')).toHaveLength(2)
    expect(all('main .button--primary:not([disabled])')).toHaveLength(1)
  })
}

/** Preload filled, with its last app ticked to save as a signed .ipa (the footer then says what installs and saves). */
export const tickSaveInstead = async () => {
  const boxes = await waitFor(() => {
    const found = all('main ul li input[type="checkbox"]')
    if (found.length < 2) throw new Error('no Save signed .ipa instead yet')
    return found
  })
  const last = boxes[boxes.length - 1]
  if (last instanceof HTMLElement) last.click()
  await waitFor(() =>
    expect(all('main input[type="checkbox"]:checked')).toHaveLength(1)
  )
  // The list and its footer, in view.
  boxes[0]?.closest('ul')?.scrollIntoView({ block: 'start' })
}

const openCatalogDetails = async (name: string, paragraphs: number) => {
  const button = await waitFor(() => {
    const found = [...all('main article button')].find(
      (candidate) => candidate.textContent?.trim() === name
    )

    if (!(found instanceof HTMLElement))
      throw new Error(`no ${name} details yet`)
    return found
  })
  button.click()
  await waitFor(() => {
    expect(
      all('[role="dialog"] [data-slot="modal-body"] > div > p')
    ).toHaveLength(paragraphs)
    expect(all('[role="dialog"] dt').length).toBeGreaterThanOrEqual(4)
  })
}

/** Code's catalog details open in Preload, with its three review paragraphs and release facts loaded. */
export const openCodeDetails = () => openCatalogDetails('Code', 3)

/** PPSSPP's catalog details open in Preload, with its six review paragraphs and release facts loaded. */
export const openPpssppDetails = () => openCatalogDetails('PPSSPP', 6)

/** Reynard's catalog details open in Preload, with its six review paragraphs and release facts loaded. */
export const openReynardDetails = () => openCatalogDetails('Reynard', 6)

/** iTorrent's catalog details open in Preload, with its six review paragraphs and release facts loaded. */
export const openItorrentDetails = () => openCatalogDetails('iTorrent', 6)

/** LinuxRunner's catalog details open in Preload, with its five review paragraphs and release facts loaded. */
export const openLinuxrunnerDetails = () => openCatalogDetails('LinuxRunner', 5)

export const openRetroarchDetails = () => openCatalogDetails('RetroArch', 4)

export const openProvenanceDetails = () => openCatalogDetails('Provenance', 4)

/** Fladder's catalog details open in Preload, with its five review paragraphs and release facts loaded. */
export const openFladderDetails = () => openCatalogDetails('Fladder', 5)

/** Aidoku's catalog details open in Preload, with its four review paragraphs and release facts loaded. */
export const openAidokuDetails = () => openCatalogDetails('Aidoku', 4)

/** Open Screen Sharing's catalog details open in Preload, with its four review paragraphs and release facts loaded. */
export const openOpenscreensharingDetails = () =>
  openCatalogDetails('Open Screen Sharing', 4)

/** TwinDesk's catalog details open in Preload, with its four review paragraphs and release facts loaded. */
export const openTwindeskDetails = () => openCatalogDetails('TwinDesk', 4)

/** Code's advanced identity choices open in Preload, with extension stripping unavailable. */
export const openRequiredCustomize = async () => {
  const add = await waitFor(() => {
    const article = [...all('main article')].find((candidate) =>
      candidate.textContent?.includes('Code')
    )
    const button = article?.querySelector('button.button')
    if (!(button instanceof HTMLElement)) throw new Error('no Code add yet')
    return button
  })
  add.click()
  const customize = await waitFor(() => {
    const found = document.querySelector('main ul li button')
    if (!(found instanceof HTMLElement)) throw new Error('no Customize yet')
    return found
  })
  customize.click()
  await waitFor(() => {
    expect(
      all('[role="dialog"] [data-testid="required-extensions"]')
    ).toHaveLength(1)
    expect(all('[role="dialog"] input[type="checkbox"]')).toHaveLength(0)
  })
}

/** The first app's advanced identity choices open in Preload. */
export const openCustomize = async () => {
  const button = await waitFor(() => {
    const found = document.querySelector('main ul li button')
    if (!(found instanceof HTMLElement)) throw new Error('no Customize yet')
    return found
  })
  button.click()
  await waitFor(() =>
    expect(all('[role="dialog"] input').length).toBeGreaterThanOrEqual(2)
  )
}

/** The first app's declared access facts open in Preload. */
export const openAccess = async () => {
  const button = await waitFor(() => {
    const found = document.querySelector(
      'main ul li button[aria-haspopup="dialog"]'
    )
    if (!(found instanceof HTMLElement)) throw new Error('no Access yet')
    return found
  })
  button.click()
  await waitFor(() =>
    expect(all('[role="dialog"] code').length).toBeGreaterThanOrEqual(1)
  )
  const permission = document.querySelector(
    '[role="dialog"] button[aria-expanded="false"]'
  )
  if (!(permission instanceof HTMLElement)) throw new Error('no permission yet')
  permission.click()
  await waitFor(() =>
    expect(
      document.querySelector('[role="dialog"] button[aria-expanded="true"]')
    ).not.toBeNull()
  )
}

/** The Devices page with its checklist open (LocalDevVPN to install, so with its QR code). */
export const checklistShown = () =>
  waitFor(() => expect(all('main svg[role="img"]')).toHaveLength(1))

/** The Apps page with its installed apps and the apps of other tools. */
export const appsShown = () =>
  waitFor(() => expect(all('main ul li').length).toBeGreaterThanOrEqual(4))

/** The Devices page with a paired Apple TV and Vision Pro, each one's facts in. */
export const codePairedShown = () =>
  waitFor(() => expect(all('main dl').length).toBeGreaterThanOrEqual(3))

const pressData = async (selector: string) => {
  const button = await waitFor(() => {
    const found = document.querySelector(selector)
    if (!(found instanceof HTMLElement)) throw new Error(`no ${selector}`)
    return found
  })
  button.click()
}

/** Devices with Pair Apple TV or Vision Pro open, both devices showing their pairing screen found. */
export const openPairDialog = async () => {
  await pressData('main [data-pair="open"]')
  await waitFor(() =>
    expect(all('[role="dialog"] [data-pair="device"]')).toHaveLength(2)
  )
}

/** The pairing dialog at its code step, for the first device found. */
export const pickPairable = async () => {
  await pressData('[role="dialog"] [data-pair="device"]')
  await waitFor(() =>
    expect(all('[role="dialog"] input:not([disabled])')).toHaveLength(1)
  )
}

/** Apps with Pairing files open, every app's row in. */
export const openPairingFiles = async () => {
  const button = await waitFor(() => {
    const found = [...all('main button')].find(
      (candidate) => candidate.getAttribute('data-pairing') === 'open'
    )

    if (!(found instanceof HTMLElement)) throw new Error('no Pairing files')

    return found
  })

  button.click()
  await waitFor(() =>
    expect(all('[role="dialog"] ul li').length).toBeGreaterThanOrEqual(5)
  )
}

/** The Developer Portal's certificates, each with what it signs on the iPhone (read after the device's apps). */
export const developerShown = () =>
  waitFor(() => {
    expect(all('main ul li').length).toBeGreaterThanOrEqual(2)
    expect(all('main ul li:first-child p')).toHaveLength(4)
  })

/** Repair SideStore with every result in (they come one by one), and the two to check on the iPhone. */
export const repairShown = () =>
  waitFor(
    () => {
      expect(all('main ul li').length).toBeGreaterThanOrEqual(9)
      expect(all('main [data-checking]')).toHaveLength(0)
    },
    { timeout: 5000 }
  )

/** Preload's Sources tab, with the built-in sources listed. */
export const showSources = async () => {
  const tab = await waitFor(() => {
    const found = all('main [role="tab"]')[1]

    if (!(found instanceof HTMLElement)) throw new Error('no tabs yet')
    return found
  })

  tab.click()
  await waitFor(() =>
    expect(all('main ul li').length).toBeGreaterThanOrEqual(2)
  )
}

/** Add all to SideStore (the first button with a QR code icon, above the rows), open with its code. */
export const openAddAllToSideStore = async () => {
  const button = await waitFor(() => {
    const found = document
      .querySelector('main button svg.lucide-qr-code')
      ?.closest('button')

    if (!found) throw new Error('no Add all to SideStore yet')
    return found
  })

  button.click()
  await waitFor(() =>
    expect(all('[role="dialog"] svg[role="img"]')).toHaveLength(1)
  )
}

/** The box a piece of text has to stay inside: its card, row, dialog, notice or page region. */
const BOXES =
  'article, li, [role="dialog"], [role="alertdialog"], [role="alert"], header, nav, main'

/** Text that runs out of its box (a long word, name or link that didn't wrap), by its words. */
export const textOutsideItsBox = (): string[] =>
  [...document.body.querySelectorAll<HTMLElement>('*')]
    .filter((element) => ownText(element).trim() !== '')
    .filter((element) => {
      const box = element.parentElement?.closest(BOXES)
      if (!box || isVisuallyHidden(element)) return false

      const inner = element.getBoundingClientRect()
      const outer = box.getBoundingClientRect()

      return inner.left < outer.left - 1 || inner.right > outer.right + 1
    })
    .map((element) => ownText(element).trim())

/** A failed run's recovery box, with its fixes. */
export const recoveryShown = () =>
  waitFor(() => expect(all('[role="alert"] button').length).toBeGreaterThan(2))

/** The Logs page has the fake Engine's lines and the debug switch. */
export const logsShown = () =>
  waitFor(() => {
    expect(all('[role="log"] button[aria-expanded]')).toHaveLength(4)
    expect(all('input[role="switch"]:not([disabled])')).toHaveLength(1)
  })

const ownText = (element: Element) =>
  [...element.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join('')

/** Hidden until focused or for screen readers only (the skip link, `sr-only`): clipped to nothing on purpose. */
const isVisuallyHidden = (element: HTMLElement) => {
  const style = getComputedStyle(element)
  const { width, height } = element.getBoundingClientRect()

  return (
    width < 2 ||
    height < 2 ||
    style.clip === 'rect(0px, 0px, 0px, 0px)' ||
    style.clipPath === 'inset(50%)'
  )
}

const isClipped = (element: HTMLElement) => {
  if (isVisuallyHidden(element)) return false
  const style = getComputedStyle(element)
  const hides =
    style.overflowX !== 'visible' || style.textOverflow === 'ellipsis'

  return hides && element.scrollWidth > element.clientWidth + 1
}

/**
 * Translated text that doesn't fit: the pseudo-locale wraps every message in brackets, so a clipped bracket is a
 * label too short for a longer language. User data (names, Apple IDs) has no brackets and may truncate by design.
 */
export const clippedTranslations = (): string[] =>
  [...document.body.querySelectorAll<HTMLElement>('*')]
    .filter((element) => ownText(element).includes('[') && isClipped(element))
    .map((element) => ownText(element).trim())

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** WCAG 2.2 AA violations axe finds on the page, one line each: the rule and where. */
export const accessibilityViolations = async (): Promise<string[]> => {
  const { violations } = await axe.run(document, {
    runOnly: { type: 'tag', values: WCAG_AA }
  })

  return violations.flatMap((violation) =>
    violation.nodes.map(
      (node) =>
        `${violation.id}: ${node.target.join(' ')} (${node.failureSummary ?? ''})`
    )
  )
}
