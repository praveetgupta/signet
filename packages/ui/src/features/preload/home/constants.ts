import type { TranslationKey } from '@ui/i18n/setup/types.ts'

/** What each catalog app is for, by catalog id; an app the catalog adds later shows without a description. */
export const catalogDescriptionKeys: Readonly<Record<string, TranslationKey>> =
  {
    sidestore: 'preload.catalog.sidestore',
    'altstore-classic': 'preload.catalog.altstoreClassic',
    'livecontainer-sidestore': 'preload.catalog.livecontainerSidestore',
    livecontainer: 'preload.catalog.livecontainer',
    delta: 'preload.catalog.delta',
    ppsspp: 'preload.catalog.ppsspp',
    armsx2: 'preload.catalog.armsx2',
    play: 'preload.catalog.play',
    aidoku: 'preload.catalog.aidoku',
    tsumiru: 'preload.catalog.tsumiru',
    itorrent: 'preload.catalog.itorrent',
    code: 'preload.catalog.code',
    'bitwarden-authenticator': 'preload.catalog.bitwardenAuthenticator',
    twindesk: 'preload.catalog.twindesk',
    openscreensharing: 'preload.catalog.openscreensharing',
    reynard: 'preload.catalog.reynard',
    fladder: 'preload.catalog.fladder',
    ish: 'preload.catalog.ish',
    linuxrunner: 'preload.catalog.linuxrunner',
    andarium: 'preload.catalog.andarium',
    retroarch: 'preload.catalog.retroarch',
    scummvm: 'preload.catalog.scummvm',
    provenance: 'preload.catalog.provenance',
    dolphinios: 'preload.catalog.dolphinios',
    vcmi: 'preload.catalog.vcmi',
    xenios: 'preload.catalog.xenios',
    utm: 'preload.catalog.utm',
    'utm-se': 'preload.catalog.utmSe',
    stikdebug: 'preload.catalog.stikdebug',
    feather: 'preload.catalog.feather'
  }

/** Fuller catalog-app details, by catalog id; sensitive permissions and upstream telemetry belong here, not cramped into the card. */
export const catalogDetailKeys: Readonly<Record<string, TranslationKey>> = {
  sidestore: 'preload.catalogDetails.sidestore',
  'altstore-classic': 'preload.catalogDetails.altstoreClassic',
  'livecontainer-sidestore': 'preload.catalogDetails.livecontainerSidestore',
  livecontainer: 'preload.catalogDetails.livecontainer',
  delta: 'preload.catalogDetails.delta',
  ppsspp: 'preload.catalogDetails.ppsspp',
  armsx2: 'preload.catalogDetails.armsx2',
  play: 'preload.catalogDetails.play',
  aidoku: 'preload.catalogDetails.aidoku',
  tsumiru: 'preload.catalogDetails.tsumiru',
  itorrent: 'preload.catalogDetails.itorrent',
  code: 'preload.catalogDetails.code',
  'bitwarden-authenticator': 'preload.catalogDetails.bitwardenAuthenticator',
  twindesk: 'preload.catalogDetails.twindesk',
  openscreensharing: 'preload.catalogDetails.openscreensharing',
  reynard: 'preload.catalogDetails.reynard',
  fladder: 'preload.catalogDetails.fladder',
  ish: 'preload.catalogDetails.ish',
  linuxrunner: 'preload.catalogDetails.linuxrunner',
  andarium: 'preload.catalogDetails.andarium',
  retroarch: 'preload.catalogDetails.retroarch',
  scummvm: 'preload.catalogDetails.scummvm',
  provenance: 'preload.catalogDetails.provenance',
  dolphinios: 'preload.catalogDetails.dolphinios',
  vcmi: 'preload.catalogDetails.vcmi',
  xenios: 'preload.catalogDetails.xenios',
  utm: 'preload.catalogDetails.utm',
  'utm-se': 'preload.catalogDetails.utmSe',
  stikdebug: 'preload.catalogDetails.stikdebug',
  feather: 'preload.catalogDetails.feather'
}

/** Severe catalog-review warnings a user must see before pressing Add; the details explain the evidence and mitigation. */
export const catalogWarningKeys: Readonly<
  Record<string, readonly TranslationKey[]>
> = {
  sidestore: ['preload.catalogWarnings.onDeviceAnisette'],
  'livecontainer-sidestore': [
    'preload.catalogWarnings.guestIsolation',
    'preload.catalogWarnings.onDeviceAnisette'
  ],
  livecontainer: ['preload.catalogWarnings.guestIsolation'],
  ppsspp: ['preload.catalogWarnings.unencryptedNetworkFeatures'],
  retroarch: ['preload.catalogWarnings.unencryptedNetworkFeatures'],
  provenance: ['preload.catalogWarnings.unencryptedNetworkFeatures'],
  itorrent: [
    'preload.catalogWarnings.swarmVisibility',
    'preload.catalogWarnings.analyticsNoOptOut'
  ],
  reynard: [
    'preload.catalogWarnings.defaultGoogleSuggestions',
    'preload.catalogWarnings.unverifiedDdi'
  ],
  linuxrunner: ['preload.catalogWarnings.unverifiedDdi'],
  stikdebug: [
    'preload.catalogWarnings.privilegedDebugger',
    'preload.catalogWarnings.unverifiedDdi'
  ],
  feather: ['preload.catalogWarnings.signingKeyStorage']
}

/** Catalog apps that get this computer's pairing file and the signing certificate once installed. */
export const pairingCatalogApps: ReadonlySet<string> = new Set([
  'sidestore',
  'livecontainer-sidestore'
])

/** Catalog apps that get only this computer's pairing file once installed; they receive no signing certificate. */
export const pairingOnlyCatalogApps: ReadonlySet<string> = new Set([
  'stikdebug',
  'feather',
  'reynard',
  'linuxrunner'
])

/** The catalog app the card marks as recommended. */
export const RECOMMENDED_CATALOG_APP = 'sidestore'

/** Where users can propose another open-source app for the curated catalog. */
export const SUGGEST_CATALOG_APP_URL =
  'https://github.com/praveetgupta/signet/issues/new?template=catalog-app.yml'

/** The id of Signet's own catalog among the sources. */
export const CATALOG_SOURCE_ID = 'signet'

/** The source filter's value for "All sources". */
export const ALL_SOURCES = 'all'

/** How many app names Add source shows from a source before adding it. */
export const PREVIEW_APPS = 4

/** Preload's tab keys (React Aria keys, not DOM ids). */
export const PreloadTabKey = { apps: 'apps', sources: 'sources' } as const

/** SideStore itself (alone, or inside LiveContainer): no Install with SideStore, since SideStore can't install itself. */
export const SIDESTORE_CATALOG_APPS: ReadonlySet<string> = new Set([
  'sidestore',
  'livecontainer-sidestore'
])
