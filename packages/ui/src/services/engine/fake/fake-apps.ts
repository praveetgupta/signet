// What the fake Engine knows about the apps the Preload page adds: a catalog app by its id, a picked file or a link
// by its name. A name with "Encrypted" in it plays an App Store app, "Future" one that needs a newer iOS, and
// "NotAnApp" a file that isn't one; StikDebug is already on the device in an older version.
import { decodeUrlComponent, ErrorCode, SignetError } from '@signet/kernel'
import type { FakeApp, FakeAppSource } from '@ui/services/engine/fake/types.ts'

const CATALOG: Readonly<Record<string, FakeApp>> = {
  sidestore: {
    name: 'SideStore',
    pairing: 'separate',
    version: '0.7.0-20260911.328+6032424a',
    releaseVersion: '0.7.0-alpha',
    extensions: 1,
    isCatalog: true,
    size: 27_770_821
  },
  'altstore-classic': {
    name: 'AltStore Classic',
    version: '2.3.4',
    extensions: 1,
    isCatalog: true,
    size: 40_617_151
  },
  'livecontainer-sidestore': {
    name: 'LiveContainer + SideStore',
    pairing: 'separate',
    version: '3.8.0',
    extensions: 4,
    isCatalog: true,
    size: 35_403_538
  },
  livecontainer: {
    name: 'LiveContainer',
    version: '3.8.0',
    extensions: 3,
    isCatalog: true,
    size: 4_707_271
  },
  delta: {
    name: 'Delta',
    version: '2.0.1',
    extensions: 0,
    isCatalog: true,
    size: 207_457_043
  },
  ppsspp: {
    name: 'PPSSPP',
    version: '20000.1.0',
    releaseVersion: 'v2.0.1',
    extensions: 0,
    isCatalog: true,
    size: 20_507_061
  },
  armsx2: {
    name: 'ARMSX2',
    version: 'iOSv2.6.1',
    extensions: 0,
    isCatalog: true,
    size: 41_420_239
  },
  play: {
    name: 'Play!',
    version: '0.72',
    extensions: 0,
    isCatalog: true,
    size: 3_588_658
  },
  aidoku: {
    name: 'Aidoku',
    version: '0.9.1',
    extensions: 0,
    isCatalog: true,
    size: 15_039_389
  },
  tsumiru: {
    name: 'Tsumiru',
    version: 'v1.7.0',
    extensions: 0,
    isCatalog: true,
    size: 17_464_944
  },
  itorrent: {
    name: 'iTorrent',
    version: '2.3.0',
    extensions: 1,
    isCatalog: true,
    size: 25_073_464
  },
  code: {
    name: 'Code',
    version: '1.12.4',
    extensions: 1,
    isCatalog: true,
    extensionsRequired: true,
    size: 386_723_038
  },
  'bitwarden-authenticator': {
    name: 'Bitwarden Authenticator',
    version: 'v2026.12.0-bwa',
    extensions: 0,
    isCatalog: true,
    size: 60_796_140
  },
  twindesk: {
    name: 'TwinDesk',
    version: '3.3.4',
    extensions: 2,
    isCatalog: true,
    size: 4_414_945
  },
  openscreensharing: {
    name: 'Open Screen Sharing',
    version: '1.1.0',
    extensions: 0,
    isCatalog: true,
    size: 12_223_656
  },
  reynard: {
    name: 'Reynard',
    pairing: 'remote',
    version: '0.25.0',
    extensions: 2,
    isCatalog: true,
    extensionsRequired: true,
    size: 111_142_431
  },
  fladder: {
    name: 'Fladder',
    version: '0.12.1',
    extensions: 0,
    isCatalog: true,
    size: 36_768_050
  },
  ish: {
    name: 'iSH',
    version: '1.3.2',
    extensions: 1,
    isCatalog: true,
    size: 4_232_682
  },
  linuxrunner: {
    name: 'LinuxRunner',
    version: '1.1.3',
    extensions: 1,
    isCatalog: true,
    size: 31_815_793
  },
  andarium: {
    name: 'Andarium',
    version: 'andarium-1.3',
    extensions: 0,
    isCatalog: true,
    size: 1_274_099_672
  },
  retroarch: {
    name: 'RetroArch',
    version: '1.22.2',
    extensions: 1,
    isCatalog: true,
    size: 461_036_714
  },
  scummvm: {
    name: 'ScummVM',
    version: '2026.4.0',
    extensions: 0,
    isCatalog: true,
    size: 148_282_206
  },
  provenance: {
    name: 'Provenance',
    version: '3.3.0',
    extensions: 3,
    isCatalog: true,
    size: 1_076_407_494
  },
  dolphinios: {
    name: 'DolphiniOS',
    version: 'v5.0.0b6',
    extensions: 0,
    isCatalog: true,
    size: 17_963_367
  },
  vcmi: {
    name: 'VCMI',
    version: '1.7.5',
    extensions: 0,
    isCatalog: true,
    size: 28_187_923
  },
  xenios: {
    name: 'XeniOS',
    version: '2.3.5',
    extensions: 0,
    isCatalog: true,
    size: 41_096_850
  },
  utm: {
    name: 'UTM',
    version: '5.0.9',
    extensions: 1,
    isCatalog: true,
    size: 150_730_029
  },
  'utm-se': {
    name: 'UTM SE',
    version: '5.0.9',
    extensions: 1,
    isCatalog: true,
    size: 237_418_770
  },
  stikdebug: {
    name: 'StikDebug',
    pairing: 'remote',
    version: '3.4.0',
    extensions: 1,
    isCatalog: true,
    installedVersion: '3.1.15',
    size: 17_399_661
  },
  feather: {
    name: 'Feather',
    pairing: 'merged',
    version: '2.10.0',
    releaseVersion: 'v2.10.1',
    extensions: 0,
    isCatalog: true,
    size: 14_207_944
  }
}

/** The app a source holds, or the error the real Engine would give reading it. */
export const fakeAppFor = (source: FakeAppSource): FakeApp => {
  if (source.kind === 'catalog') {
    const app = CATALOG[source.appId]
    if (!app)
      throw new SignetError(ErrorCode.ReleaseSourceGone, {
        data: { appId: source.appId }
      })
    return source.channel === 'nightly'
      ? { ...app, version: 'nightly-20261018' }
      : app
  }
  const linkName =
    source.kind === 'url'
      ? new URL(source.url).pathname.split('/').pop()
      : undefined
  const name =
    source.kind === 'url'
      ? decodeUrlComponent(linkName ?? '') || linkName || 'download.ipa'
      : source.file.name
  if (name.includes('NotAnApp'))
    throw new SignetError(ErrorCode.InvalidBundle, { data: { name } })
  if (name.includes('Encrypted'))
    throw new SignetError(ErrorCode.EncryptedBinary, { data: { name } })
  return {
    name: name.replace(/\.ipa$/i, '') || 'App',
    version: '1.0',
    extensions: name.includes('Widget') ? 1 : 0,
    isCatalog: false,
    isDirect: source.kind === 'url',
    isInstalled: source.kind === 'installed',
    checksumVerified: source.kind === 'url' && source.sha256 !== undefined,
    needsIos: name.includes('Future') ? '27.0' : undefined
  }
}

const emptyCapabilities = {
  usageDescriptions: [],
  backgroundModes: [],
  requiredDeviceCapabilities: [],
  bonjourServices: [],
  externalAccessoryProtocols: [],
  applicationQuerySchemes: [],
  urlSchemes: [],
  transportSecurity: {
    allowsArbitraryLoads: false,
    allowsArbitraryLoadsForMedia: false,
    allowsArbitraryLoadsInWebContent: false,
    allowsLocalNetworking: false,
    exceptionDomains: [],
    insecureExceptionDomains: []
  },
  entitlementKeys: [],
  activeEntitlementKeys: [],
  fileSharingEnabled: false,
  openingDocumentsInPlace: false,
  nestedPrivacyManifests: []
} as const

const sideStoreCapabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: [
        'SideStore uses the local network to refresh apps with your pairing service.'
      ]
    }
  ],
  backgroundModes: ['audio', 'fetch', 'processing', 'remote-notification'],
  bonjourServices: ['_altserver._tcp', '_remotepairing._tcp'],
  applicationQuerySchemes: ['sidestore-com.SideStore.SideStore'],
  urlSchemes: ['sidestore', 'sidestore-com.SideStore.SideStore'],
  transportSecurity: {
    ...emptyCapabilities.transportSecurity,
    allowsArbitraryLoads: true
  },
  entitlementKeys: [
    'aps-environment',
    'com.apple.developer.siri',
    'com.apple.developer.team-identifier',
    'get-task-allow'
  ],
  activeEntitlementKeys: [
    'aps-environment',
    'com.apple.developer.siri',
    'com.apple.developer.team-identifier',
    'get-task-allow'
  ],
  fileSharingEnabled: true,
  openingDocumentsInPlace: true
}

const altStoreCapabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: [
        'AltStore uses the local network to find and communicate with AltServer.'
      ]
    }
  ],
  backgroundModes: ['fetch', 'processing', 'remote-notification'],
  requiredDeviceCapabilities: ['arm64'],
  bonjourServices: ['_altserver._tcp', '_remotepairing-pairable-host._tcp'],
  applicationQuerySchemes: [
    'altstore-com.rileytestut.AltStore',
    'altstore-com.rileytestut.AltStore.Beta',
    'altstore-com.rileytestut.Clip',
    'altstore-com.rileytestut.Clip.Beta',
    'altstore-com.rileytestut.Delta',
    'altstore-com.rileytestut.Delta.Beta',
    'altstore-com.rileytestut.Delta.Lite',
    'altstore-com.rileytestut.Delta.Lite.Beta',
    'stikjit'
  ],
  urlSchemes: ['altstore', 'altstore-classic'],
  entitlementKeys: [
    'application-identifier',
    'aps-environment',
    'com.apple.developer.siri',
    'com.apple.developer.team-identifier',
    'com.apple.security.application-groups',
    'get-task-allow'
  ],
  activeEntitlementKeys: [
    'application-identifier',
    'aps-environment',
    'com.apple.developer.siri',
    'com.apple.developer.team-identifier',
    'com.apple.security.application-groups'
  ],
  privacyManifest: {
    valid: true,
    tracking: false,
    trackingDomains: [],
    collectedDataTypes: [],
    accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
    collectedData: [],
    accessedApis: [
      {
        type: 'NSPrivacyAccessedAPICategoryUserDefaults',
        reasons: ['1C8F.1', 'CA92.1']
      }
    ]
  },
  nestedPrivacyManifests: [
    {
      path: 'Frameworks/OpenSSL.framework',
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [],
      accessedApiTypes: [],
      collectedData: [],
      accessedApis: []
    },
    ...[
      'TelemetryDeck_TelemetryClient.bundle',
      'TelemetryDeck_TelemetryDeck.bundle'
    ].map((path) => ({
      path,
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [
        'NSPrivacyCollectedDataTypeDeviceID',
        'NSPrivacyCollectedDataTypeProductInteraction'
      ],
      accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
      collectedData: [
        {
          type: 'NSPrivacyCollectedDataTypeDeviceID',
          linked: false,
          tracking: false,
          purposes: ['NSPrivacyCollectedDataTypePurposeAnalytics']
        },
        {
          type: 'NSPrivacyCollectedDataTypeProductInteraction',
          linked: false,
          tracking: false,
          purposes: ['NSPrivacyCollectedDataTypePurposeAnalytics']
        }
      ],
      accessedApis: [
        {
          type: 'NSPrivacyAccessedAPICategoryUserDefaults',
          reasons: ['CA92.1']
        }
      ]
    }))
  ]
}

const deltaCapabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: [
        'Delta uses the local network to communicate with AltServer, enable JIT, and connect to Epilogue Operator devices.'
      ]
    },
    {
      key: 'NSMicrophoneUsageDescription',
      explanations: [
        'Delta uses your microphone to emulate the Nintendo DS microphone.'
      ]
    },
    {
      key: 'NSPhotoLibraryAddUsageDescription',
      explanations: [
        'Please allow Delta to save screenshots to your Photo Library.'
      ]
    },
    {
      key: 'NSPhotoLibraryUsageDescription',
      explanations: [
        'Press “OK” to allow Delta to use images from your Photo Library as game artwork.'
      ]
    }
  ],
  requiredDeviceCapabilities: ['arm64'],
  bonjourServices: ['_altserver._tcp'],
  applicationQuerySchemes: ['altstore', 'dbapi-2', 'dbapi-8-emm'],
  urlSchemes: [
    'com.googleusercontent.apps.457607414709-7oc45nq59frd7rre6okq22fafftd55g1',
    'db-f5btgysf9ma9bb6',
    'delta'
  ],
  entitlementKeys: [
    'application-identifier',
    'beta-reports-active',
    'com.apple.developer.declared-age-range',
    'com.apple.developer.storekit.custom-purchase-link.allowed-regions',
    'com.apple.developer.team-identifier',
    'get-task-allow'
  ],
  activeEntitlementKeys: [
    'application-identifier',
    'beta-reports-active',
    'com.apple.developer.declared-age-range',
    'com.apple.developer.storekit.custom-purchase-link.allowed-regions',
    'com.apple.developer.team-identifier'
  ],
  fileSharingEnabled: true,
  nestedPrivacyManifests: [
    {
      path: 'AppAuthCore_Privacy.bundle',
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [],
      accessedApiTypes: [],
      collectedData: [],
      accessedApis: []
    },
    {
      path: 'Frameworks/ZIPFoundation.framework',
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [],
      accessedApiTypes: ['NSPrivacyAccessedAPICategoryFileTimestamp'],
      collectedData: [],
      accessedApis: [
        {
          type: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          reasons: ['3B52.1']
        }
      ]
    },
    {
      path: 'RevenueCat_RevenueCat.bundle',
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: ['NSPrivacyCollectedDataTypePurchaseHistory'],
      accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
      collectedData: [
        {
          type: 'NSPrivacyCollectedDataTypePurchaseHistory',
          linked: false,
          tracking: false,
          purposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
        }
      ],
      accessedApis: [
        {
          type: 'NSPrivacyAccessedAPICategoryUserDefaults',
          reasons: ['CA92.1']
        }
      ]
    }
  ]
}

const armsx2Capabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: [
        'ARMSX2 uses local network access for PS2 online play through DEV9 sockets.'
      ]
    },
    {
      key: 'NSMotionUsageDescription',
      explanations: [
        'ARMSX2 uses device motion to control the emulated right analog stick when Gyroscope Camera is enabled.'
      ]
    }
  ],
  requiredDeviceCapabilities: ['arm64'],
  applicationQuerySchemes: ['stikdebug', 'stikjit'],
  urlSchemes: ['armsx2', 'armsx2-ios', 'armsx2ios'],
  fileSharingEnabled: true,
  openingDocumentsInPlace: true
}

const directFileCapabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSCameraUsageDescription',
      explanations: ['Scan and import photos into your projects.']
    },
    {
      key: 'NSPhotoLibraryUsageDescription',
      explanations: ['Choose screenshots and artwork from your library.']
    }
  ],
  fileSharingEnabled: true,
  privacyManifest: {
    valid: true,
    tracking: false,
    trackingDomains: [],
    collectedDataTypes: ['NSPrivacyCollectedDataTypeUserID'],
    accessedApiTypes: ['NSPrivacyAccessedAPICategoryFileTimestamp'],
    collectedData: [
      {
        type: 'NSPrivacyCollectedDataTypeUserID',
        linked: true,
        tracking: false,
        purposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
      }
    ],
    accessedApis: [
      {
        type: 'NSPrivacyAccessedAPICategoryFileTimestamp',
        reasons: ['C617.1']
      }
    ]
  },
  nestedPrivacyManifests: [
    {
      path: 'Frameworks/SQLite.framework',
      valid: true,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [],
      accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
      collectedData: [],
      accessedApis: [
        {
          type: 'NSPrivacyAccessedAPICategoryUserDefaults',
          reasons: ['CA92.1']
        }
      ]
    }
  ]
}

const playCapabilities = {
  ...emptyCapabilities,
  usageDescriptions: [
    {
      key: 'NSLocalNetworkUsageDescription',
      explanations: [
        'Play! uses the local network to find and communicate with AltServer.'
      ]
    }
  ],
  requiredDeviceCapabilities: ['arm64', 'opengles-3'],
  bonjourServices: ['_altserver._tcp'],
  transportSecurity: {
    ...emptyCapabilities.transportSecurity,
    allowsArbitraryLoads: true
  },
  fileSharingEnabled: true,
  openingDocumentsInPlace: true
}

/** Enough realistic declarations for the browser host to demonstrate the pre-install access disclosure. */
const capabilitiesFor = (app: FakeApp) => {
  if (app.name === 'SideStore') return sideStoreCapabilities
  if (app.name === 'AltStore Classic') return altStoreCapabilities
  if (app.name === 'Delta') return deltaCapabilities
  if (app.name === 'ARMSX2') return armsx2Capabilities
  if (app.name === 'Play!') return playCapabilities
  if (app.isCatalog) return emptyCapabilities

  return directFileCapabilities
}

/** The plan the fake Engine gives an app: its name and version, App IDs, slots, and what keeps it off the device. */
export const fakePlanFor = (
  app: FakeApp,
  team: unknown,
  iosVersion: string,
  customize?: {
    readonly displayName?: string | undefined
    readonly bundleId?: string | undefined
    readonly stripExtensions?: boolean | undefined
  }
) => {
  const bundleId = `com.example.${app.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`
  const teamId = (team as { readonly id: string }).id
  const originalIds = [
    bundleId,
    ...Array.from({ length: app.extensions }, (_, n) => `${bundleId}.ext${n}`)
  ]
  const newMainBundleId = customize?.bundleId ?? `${bundleId}.${teamId}`
  const extensionCount =
    customize?.stripExtensions && app.extensionsRequired !== true
      ? 0
      : app.extensions
  const finalIds = [
    newMainBundleId,
    ...Array.from(
      { length: extensionCount },
      (_, n) => `${newMainBundleId}.ext${n}`
    )
  ]

  return {
    team,
    ...(app.isDirect ? { downloadSha256: 'f'.repeat(64) } : {}),
    inspection: {
      app: {
        path: `Payload/${app.name}.app`,
        identifier: bundleId,
        name: app.name,
        version: app.version,
        deviceFamilies: [1, 2],
        architectures: ['arm64']
      },
      nested: originalIds.slice(1).map((identifier, n) => ({
        path: `PlugIns/Ext${n}.appex`,
        kind: 'appex',
        identifier,
        name: `Ext${n}`
      })),
      appGroups: [],
      keychainAccessGroups: [],
      altAppGroups: [],
      capabilities: capabilitiesFor(app)
    },
    ...(app.needsIos
      ? {
          compatibility: {
            code: ErrorCode.UnsupportedIos,
            data: { minimumOSVersion: app.needsIos, iosVersion }
          }
        }
      : {}),
    identity: {
      newMainBundleId,
      bundles: [
        { identifier: newMainBundleId, name: app.name },
        ...finalIds.slice(1).map((identifier, n) => ({
          identifier,
          name: `Ext${n}`
        }))
      ]
    },
    ...(app.installedVersion ? { installedVersion: app.installedVersion } : {}),
    appIds: {
      reuse: app.installedVersion ? finalIds : [],
      create: app.installedVersion ? [] : finalIds,
      available: 8,
      enough: true,
      nextSlotAt: new Date('2026-10-19T00:00:00Z')
    },
    freeSlots: { occupied: [{ bundleId: 'com.example.other' }], limit: 3 },
    certificate: { stored: true, reusable: true, onTeam: 1 },
    sharesCertificate:
      app.name.includes('SideStore') || app.name === 'AltStore Classic'
  }
}
