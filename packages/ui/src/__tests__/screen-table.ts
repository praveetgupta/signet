// The main screens the browser tests show, each brought to the state worth checking (and photographing).
import {
  anisetteShown,
  appsShown,
  checklistShown,
  codePairedShown,
  developerShown,
  fillPreload,
  localNetworkNoticeShown,
  logsShown,
  openAccess,
  openAddAllToSideStore,
  openAidokuDetails,
  openCodeDetails,
  openCustomize,
  openFladderDetails,
  openItorrentDetails,
  openLinuxrunnerDetails,
  openOpenscreensharingDetails,
  openPairDialog,
  openPairingFiles,
  openPpssppDetails,
  openProvenanceDetails,
  openRequiredCustomize,
  openRetroarchDetails,
  openReynardDetails,
  openTwindeskDetails,
  pickPairable,
  planShown,
  pressInstall,
  recoveryShown,
  renderChangelog,
  renderGuide,
  renderGuideBanner,
  renderScreen,
  renderTour,
  renderUpdateScreen,
  renderWhatsNew,
  repairShown,
  type ScreenOptions,
  showSources,
  tickSaveInstead
} from '@ui/__tests__/screens.ts'

const NEXT = '0.1.0-alpha.99'
const RELEASE = `https://github.com/praveetgupta/signet/releases/tag/v${NEXT}`

export const screens = {
  'guide-welcome': (options: ScreenOptions) => renderGuide('welcome', options),
  'guide-computer': (options: ScreenOptions) =>
    renderGuide('computer', { ...options, scenario: 'computer-not-ready' }),
  'guide-iphone': (options: ScreenOptions) => renderGuide('iphone', options),
  'guide-appleid': (options: ScreenOptions) =>
    renderGuide('appleid', { ...options, scenario: 'two-teams' }),
  'guide-install': async (options: ScreenOptions) => {
    await renderGuide('install', options)
    await planShown()
  },
  'guide-onphone': (options: ScreenOptions) =>
    renderGuide('onphone', { ...options, scenario: 'checklist-todo' }),
  'guide-around': (options: ScreenOptions) => renderGuide('around', options),
  'guide-banner': (options: ScreenOptions) => renderGuideBanner(options),
  'tour-sidebar': (options: ScreenOptions) => renderTour(3, options),
  'tour-top-bar': (options: ScreenOptions) => renderTour(6, options),
  'install-home': async (options: ScreenOptions) => {
    await renderScreen('/install', options)
    await planShown()
  },
  'install-failed': async (options: ScreenOptions) => {
    await renderScreen('/install', { ...options, scenario: 'device-locked' })
    await planShown()
    await pressInstall()
    await recoveryShown()
  },
  preload: async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await fillPreload()
  },
  'preload-catalog-detail': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openCodeDetails()
  },
  'preload-catalog-detail-ppsspp': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openPpssppDetails()
  },
  'preload-catalog-detail-itorrent': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openItorrentDetails()
  },
  'preload-catalog-detail-aidoku': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openAidokuDetails()
  },
  'preload-catalog-detail-fladder': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openFladderDetails()
  },
  'preload-catalog-detail-openscreensharing': async (
    options: ScreenOptions
  ) => {
    await renderScreen('/preload', options)
    await openOpenscreensharingDetails()
  },
  'preload-catalog-detail-twindesk': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openTwindeskDetails()
  },
  'preload-catalog-detail-linuxrunner': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openLinuxrunnerDetails()
  },
  'preload-catalog-detail-retroarch': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openRetroarchDetails()
  },
  'preload-catalog-detail-provenance': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openProvenanceDetails()
  },
  'preload-catalog-detail-reynard': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openReynardDetails()
  },
  'preload-customize': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await fillPreload()
    await openCustomize()
  },
  'preload-customize-required': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await openRequiredCustomize()
  },
  'preload-access': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await fillPreload()
    await openAccess()
  },
  'preload-save': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await fillPreload()
    await tickSaveInstead()
  },
  'preload-sources': async (options: ScreenOptions) => {
    await renderScreen('/preload', options)
    await showSources()
  },
  'sidestore-qr': async (options: ScreenOptions) => {
    await renderScreen('/preload', { ...options, scenario: 'sources-added' })
    await showSources()
    await openAddAllToSideStore()
  },
  devices: async (options: ScreenOptions) => {
    await renderScreen('/devices', { ...options, scenario: 'checklist-todo' })
    await checklistShown()
  },
  'devices-local-network': async (options: ScreenOptions) => {
    await renderScreen('/devices', {
      ...options,
      scenario: 'local-network-denied'
    })
    await localNetworkNoticeShown()
  },
  'devices-tv': async (options: ScreenOptions) => {
    await renderScreen('/devices', { ...options, scenario: 'paired-tv' })
    await codePairedShown()
  },
  'pair-find': async (options: ScreenOptions) => {
    await renderScreen('/devices', options)
    await openPairDialog()
  },
  'pair-code': async (options: ScreenOptions) => {
    await renderScreen('/devices', options)
    await openPairDialog()
    await pickPairable()
  },
  apps: async (options: ScreenOptions) => {
    await renderScreen('/apps', options)
    await appsShown()
  },
  'pairing-files': async (options: ScreenOptions) => {
    await renderScreen('/apps', options)
    await appsShown()
    await openPairingFiles()
  },
  developer: async (options: ScreenOptions) => {
    await renderScreen('/developer', options)
    await developerShown()
  },
  repair: async (options: ScreenOptions) => {
    await renderScreen('/apps/sidestore', {
      ...options,
      scenario: 'sidestore-unknown'
    })
    await repairShown()
  },
  logs: async (options: ScreenOptions) => {
    await renderScreen('/logs', options)
    await logsShown()
  },
  settings: async (options: ScreenOptions) => {
    await renderScreen('/settings', options)
  },
  'settings-anisette': async (options: ScreenOptions) => {
    await renderScreen('/settings#anisette', options)
    await anisetteShown()
  },
  'whats-new': renderWhatsNew,
  changelog: renderChangelog,
  'update-downloading': async (options: ScreenOptions) => {
    await renderUpdateScreen(
      {
        phase: 'downloading',
        version: NEXT,
        transferred: 41_000_000,
        total: 102_000_000,
        bytesPerSecond: 6_400_000
      },
      options
    )
  },
  'update-failed': async (options: ScreenOptions) => {
    await renderUpdateScreen(
      {
        phase: 'failed',
        version: NEXT,
        reason: 'net::ERR_CONNECTION_RESET',
        url: RELEASE
      },
      options
    )
  },
  'update-manual': async (options: ScreenOptions) => {
    await renderUpdateScreen(
      {
        phase: 'manual',
        version: NEXT,
        packageType: 'deb',
        fileName: `Signet-${NEXT}-linux-amd64.deb`,
        url: RELEASE
      },
      options
    )
  }
} satisfies Record<string, (options: ScreenOptions) => Promise<void>>
