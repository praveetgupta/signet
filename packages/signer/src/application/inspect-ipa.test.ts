import { describe, expect, it } from 'vitest'

import {
  addBundle,
  encrypted,
  fileAt,
  fixtureAppTree,
  infoAt,
  setFile,
  withEntitlements
} from '@signer/__tests__/app-tree.ts'
import { readFixture } from '@signer/__tests__/fixtures.ts'
import { inspectIpa } from '@signer/application/inspect-ipa.ts'
import { MINIMUM_OS_VERSION } from '@signer/domain/bundle/info-keys.ts'
import type { BundleTree } from '@signer/domain/bundle/types.ts'
import {
  CPU_SUBTYPE_ARM_V7,
  CPU_TYPE_ARM,
  LC_BUILD_VERSION
} from '@signer/domain/macho/constants.ts'
import { packVersion } from '@signer/domain/macho/version.ts'
import { planSideloadIdentity } from '@signer/domain/sideload/identity-plan.ts'
import { writeIpa } from '@signer/infrastructure/ipa/index.ts'
import {
  bytesFileSource,
  concatBytes,
  createDict,
  ErrorCode,
  type FileSource,
  type PlistValue,
  serializeXmlPlist,
  silentLogger,
  withKey
} from '@signet/kernel'

const MAIN = 'com.ipaforge.fixture.app'
const TEAM = 'ABCDE12345'

const ipaOf = async (app: BundleTree): Promise<FileSource> => {
  const chunks: Uint8Array[] = []
  for await (const chunk of writeIpa(
    { appName: 'Test.app', app, extras: new Map() },
    { logger: silentLogger }
  )) {
    chunks.push(chunk)
  }
  return bytesFileSource('Test.ipa', concatBytes(chunks))
}

const setInfoKeyAt = (
  tree: BundleTree,
  bundlePath: string,
  key: string,
  value: PlistValue
): void => {
  setFile(
    tree,
    bundlePath ? `${bundlePath}/Info.plist` : 'Info.plist',
    serializeXmlPlist(withKey(infoAt(tree, bundlePath), key, value))
  )
}

const setInfoKey = (tree: BundleTree, key: string, value: PlistValue): void =>
  setInfoKeyAt(tree, '', key, value)

/** A copy of a thin Mach-O relabelled as 32-bit ARMv7 (cputype and cpusubtype, little-endian). */
const asArmv7 = (executable: Uint8Array): Uint8Array => {
  const bytes = executable.slice()
  const view = new DataView(bytes.buffer)
  view.setInt32(4, CPU_TYPE_ARM, true)
  view.setInt32(8, CPU_SUBTYPE_ARM_V7, true)
  return bytes
}

/** A copy of a thin Mach-O whose LC_BUILD_VERSION minimum is replaced. */
const withMinimumOs = (
  executable: Uint8Array,
  major: number,
  minor = 0
): Uint8Array => {
  const bytes = executable.slice()
  const view = new DataView(bytes.buffer)
  const ncmds = view.getUint32(16, true)
  let offset = 32
  for (let index = 0; index < ncmds; index++) {
    const cmd = view.getUint32(offset, true)
    const size = view.getUint32(offset + 4, true)
    if (cmd === LC_BUILD_VERSION) {
      view.setUint32(offset + 12, packVersion(major, minor), true)
      return bytes
    }
    offset += size
  }
  throw new Error('fixture has no LC_BUILD_VERSION')
}

/** The fixture app with an ExtensionKit extension, a watch app and its extension. */
const nestedTree = (): BundleTree => {
  const tree = fixtureAppTree()
  addBundle(tree, 'Extensions/Kit.appex', [
    ['CFBundleIdentifier', `${MAIN}.kit`],
    ['CFBundleDisplayName', 'Kit Display']
  ])
  addBundle(tree, 'Watch/W.app', [
    ['CFBundleIdentifier', `${MAIN}.watchkitapp`],
    ['CFBundleName', 'Watch Name']
  ])
  addBundle(tree, 'Watch/W.app/PlugIns/X.appex', [
    ['CFBundleIdentifier', `${MAIN}.watchkitapp.ext`]
  ])
  return tree
}

describe('inspectIpa', () => {
  it('reports the app, every provisioned nested bundle and the declared groups', async () => {
    const tree = nestedTree()
    setInfoKeyAt(
      tree,
      'Extensions/Kit.appex',
      'NSExtension',
      createDict([['NSExtensionPointIdentifier', 'com.apple.share-services']])
    )
    const entitlements = createDict([
      [
        'com.apple.security.application-groups',
        [`group.${MAIN}`, 'group.com.ipaforge.shared']
      ],
      ['keychain-access-groups', ['OLDTEAM456.com.ipaforge.shared']],
      ['get-task-allow', false],
      ['com.apple.developer.kernel.increased-memory-limit', true],
      ['com.apple.developer.kernel.increased-debugging-memory-limit', true]
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), entitlements),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))
    expect(inspection).toEqual({
      app: {
        path: 'Payload/Test.app',
        identifier: MAIN,
        name: 'Test',
        version: '1.0',
        minimumOSVersion: '14.0',
        deviceFamilies: [1],
        architectures: ['arm64'],
        activeEntitlementKeys: [
          'com.apple.developer.kernel.increased-debugging-memory-limit',
          'com.apple.developer.kernel.increased-memory-limit',
          'com.apple.security.application-groups',
          'keychain-access-groups'
        ],
        entitlementValues: [
          {
            key: 'com.apple.security.application-groups',
            values: [`group.${MAIN}`, 'group.com.ipaforge.shared']
          },
          {
            key: 'keychain-access-groups',
            values: ['<team-id>.com.ipaforge.shared']
          }
        ]
      },
      nested: [
        {
          path: 'Extensions/Kit.appex',
          kind: 'appex',
          identifier: `${MAIN}.kit`,
          name: 'Kit Display',
          activeEntitlementKeys: [],
          extensionPoint: 'com.apple.share-services'
        },
        {
          path: 'PlugIns/Ext.appex',
          kind: 'appex',
          identifier: `${MAIN}.ext`,
          name: 'Ext',
          activeEntitlementKeys: [],
          extensionPoint: 'com.apple.widgetkit-extension'
        },
        {
          path: 'Watch/W.app',
          kind: 'watch-app',
          identifier: `${MAIN}.watchkitapp`,
          name: 'Watch Name',
          activeEntitlementKeys: []
        },
        {
          path: 'Watch/W.app/PlugIns/X.appex',
          kind: 'appex',
          identifier: `${MAIN}.watchkitapp.ext`,
          name: 'X',
          activeEntitlementKeys: []
        }
      ],
      appGroups: [`group.${MAIN}`, 'group.com.ipaforge.shared'],
      keychainAccessGroups: ['OLDTEAM456.com.ipaforge.shared'],
      altAppGroups: [`group.${MAIN}`],
      capabilities: {
        usageDescriptions: [],
        backgroundModes: [],
        requiredDeviceCapabilities: ['arm64'],
        bonjourServices: [],
        externalAccessoryProtocols: [],
        applicationQuerySchemes: ['sidestore'],
        urlSchemes: [],
        transportSecurity: {
          allowsArbitraryLoads: false,
          allowsArbitraryLoadsForMedia: false,
          allowsArbitraryLoadsInWebContent: false,
          allowsLocalNetworking: false,
          exceptionDomains: [],
          insecureExceptionDomains: []
        },
        entitlementKeys: [
          'com.apple.developer.kernel.increased-debugging-memory-limit',
          'com.apple.developer.kernel.increased-memory-limit',
          'com.apple.security.application-groups',
          'get-task-allow',
          'keychain-access-groups'
        ],
        activeEntitlementKeys: [
          'com.apple.developer.kernel.increased-debugging-memory-limit',
          'com.apple.developer.kernel.increased-memory-limit',
          'com.apple.security.application-groups',
          'keychain-access-groups'
        ],
        fileSharingEnabled: false,
        openingDocumentsInPlace: false,
        nestedPrivacyManifests: []
      }
    })

    const plan = planSideloadIdentity(inspection, TEAM)
    expect(plan.bundles.map((bundle) => bundle.identifier)).toEqual([
      `${MAIN}.${TEAM}`,
      `${MAIN}.${TEAM}.kit`,
      `${MAIN}.${TEAM}.ext`,
      `${MAIN}.${TEAM}.watchkitapp`,
      `${MAIN}.${TEAM}.watchkitapp.ext`
    ])
    expect(plan.bundles[0]?.increasedMemoryLimit).toBe(true)
    expect(plan.bundles[0]?.increasedDebuggingMemoryLimit).toBe(true)
    expect(plan.bundles[1]?.increasedMemoryLimit).toBeUndefined()
    expect(plan.bundles[1]?.increasedDebuggingMemoryLimit).toBeUndefined()
    expect(plan.appGroup).toBe(`group.${MAIN}.${TEAM}`)
  })

  it('normalizes signing-team prefixes inside entitlement values', async () => {
    const inspectWithTeam = async (team: string) => {
      const tree = fixtureAppTree()
      setFile(
        tree,
        'Test',
        await withEntitlements(
          fileAt(tree, 'Test'),
          createDict([
            ['com.apple.developer.team-identifier', team],
            [
              'keychain-access-groups',
              [`${team}.com.example.shared`, 'OTHERTEAM1.com.example.other']
            ]
          ])
        ),
        0o755
      )

      return inspectIpa(await ipaOf(tree))
    }
    const inspection = await inspectWithTeam('TEAM123456')
    const expected = [
      {
        key: 'keychain-access-groups',
        values: ['<team-id>.com.example.shared', 'OTHERTEAM1.com.example.other']
      }
    ]

    expect(inspection.app.entitlementValues).toEqual(expected)
    expect((await inspectWithTeam('TEAM654321')).app.entitlementValues).toEqual(
      expected
    )
  })

  it('normalizes structurally team-prefixed values without a team entitlement', async () => {
    const tree = fixtureAppTree()
    setFile(
      tree,
      'Test',
      await withEntitlements(
        fileAt(tree, 'Test'),
        createDict([
          [
            'keychain-access-groups',
            [
              'AAAAA11111.com.example.shared',
              '$(AppIdentifierPrefix)com.example.variable'
            ]
          ],
          [
            'com.apple.developer.ubiquity-kvstore-identifier',
            'AAAAA11111.com.example.store'
          ]
        ])
      ),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.app.entitlementValues).toEqual([
      {
        key: 'com.apple.developer.ubiquity-kvstore-identifier',
        values: ['<team-id>.com.example.store']
      },
      {
        key: 'keychain-access-groups',
        values: [
          '<team-id>.com.example.shared',
          '<team-id>.com.example.variable'
        ]
      }
    ])
  })

  it('digests entitlement values beyond the review display cap', async () => {
    const inspectWithGroups = async (count: number, replacement?: string) => {
      const tree = fixtureAppTree()
      const groups = Array.from(
        { length: count },
        (_, index) => `group.com.example.${index}`
      )
      if (replacement) groups[groups.length - 1] = replacement
      setFile(
        tree,
        'Test',
        await withEntitlements(
          fileAt(tree, 'Test'),
          createDict([['com.apple.security.application-groups', groups]])
        ),
        0o755
      )

      return inspectIpa(await ipaOf(tree))
    }
    const first = await inspectWithGroups(65)
    const fact = first.app.entitlementValues?.find(
      (entry) => entry.key === 'com.apple.security.application-groups'
    )

    expect(fact?.values).toHaveLength(64)
    expect(fact?.valueCount).toBe(65)
    expect(fact?.valuesSha256).toMatch(/^[0-9a-f]{64}$/)

    const changed = await inspectWithGroups(65, 'group.com.example.changed')
    const changedFact = changed.app.entitlementValues?.find(
      (entry) => entry.key === 'com.apple.security.application-groups'
    )
    expect(changedFact?.valuesSha256).not.toBe(fact?.valuesSha256)
  })

  it('requires exact boolean entitlement declarations', async () => {
    const tree = fixtureAppTree()
    setFile(
      tree,
      'Test',
      await withEntitlements(
        fileAt(tree, 'Test'),
        createDict([
          ['com.apple.developer.kernel.increased-memory-limit', 'true'],
          [
            'com.apple.developer.kernel.increased-debugging-memory-limit',
            'true'
          ],
          ['com.apple.developer.sustained-execution', 'true'],
          ['com.apple.developer.group-session', 'true']
        ])
      ),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))
    const plan = planSideloadIdentity(inspection, TEAM)

    expect(inspection.app.activeEntitlementKeys).toEqual([])
    expect(plan.bundles[0]?.increasedMemoryLimit).toBeUndefined()
    expect(plan.bundles[0]?.increasedDebuggingMemoryLimit).toBeUndefined()
  })

  it('normalizes the free-team capabilities declared by executable entitlements', async () => {
    const tree = fixtureAppTree()
    const entitlements = createDict([
      ['com.apple.developer.healthkit', true],
      ['com.apple.developer.homekit', true],
      ['inter-app-audio', true],
      ['com.apple.external-accessory.wireless-configuration', true],
      [
        'com.apple.developer.default-data-protection',
        'NSFileProtectionCompleteUnlessOpen'
      ]
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), entitlements),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))
    expect(inspection.app.capabilities).toEqual([
      { kind: 'healthkit' },
      { kind: 'homekit' },
      { kind: 'inter-app-audio' },
      { kind: 'wireless-accessory-configuration' },
      { kind: 'data-protection', level: 'unless-open' }
    ])
    expect(
      planSideloadIdentity(inspection, TEAM).bundles[0]?.capabilities
    ).toEqual(inspection.app.capabilities)
  })

  it('normalizes evidence-backed paid-team capabilities declared by executable entitlements', async () => {
    const tree = fixtureAppTree()
    const entitlements = createDict([
      ['com.apple.developer.siri', true],
      ['com.apple.developer.networking.multipath', true],
      ['com.apple.developer.networking.HotspotConfiguration', true],
      ['com.apple.developer.networking.wifi-info', true],
      [
        'com.apple.developer.authentication-services.autofill-credential-provider',
        true
      ],
      ['com.apple.developer.associated-domains', ['applinks:example.com']],
      ['com.apple.developer.nfc.readersession.formats', ['NDEF']],
      ['com.apple.developer.game-center', true],
      [
        'com.apple.developer.networking.networkextension',
        ['packet-tunnel-provider']
      ],
      ['com.apple.developer.networking.vpn.api', ['allow-vpn']],
      ['com.apple.developer.wifi-aware', ['Publish', 'Subscribe']],
      ['com.apple.developer.coremedia.hls.low-latency', true],
      ['com.apple.developer.kernel.extended-virtual-addressing', true],
      ['com.apple.developer.sustained-execution', true],
      ['com.apple.developer.group-session', true],
      ['com.apple.developer.user-fonts', ['app-usage', 'system-installation']],
      ['com.apple.developer.applesignin', ['Default']],
      ['aps-environment', 'development'],
      ['com.apple.developer.ClassKit-environment', 'development']
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), entitlements),
      0o755
    )

    expect((await inspectIpa(await ipaOf(tree))).app.capabilities).toEqual([
      { kind: 'siri' },
      { kind: 'multipath' },
      { kind: 'hotspot' },
      { kind: 'access-wifi-information' },
      { kind: 'autofill-credential-provider' },
      { kind: 'game-center' },
      { kind: 'low-latency-hls' },
      { kind: 'extended-virtual-addressing' },
      { kind: 'sustained-execution' },
      { kind: 'group-activities' },
      { kind: 'associated-domains' },
      { kind: 'nfc-tag-reading' },
      { kind: 'network-extensions' },
      { kind: 'personal-vpn' },
      { kind: 'wifi-aware' },
      { kind: 'user-fonts' },
      { kind: 'sign-in-with-apple' },
      { kind: 'push-notifications' },
      { kind: 'classkit' }
    ])
  })

  it('requests HealthKit when only background delivery is declared', async () => {
    const tree = fixtureAppTree()
    const entitlements = createDict([
      ['com.apple.developer.healthkit.background-delivery', true]
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), entitlements),
      0o755
    )

    expect((await inspectIpa(await ipaOf(tree))).app.capabilities).toEqual([
      { kind: 'healthkit' }
    ])
  })

  it('ignores malformed or inactive capability entitlement values', async () => {
    const tree = fixtureAppTree()
    const entitlements = createDict([
      ['com.apple.developer.healthkit', 'yes'],
      ['com.apple.developer.homekit', false],
      ['com.apple.developer.siri', 'true'],
      ['com.apple.developer.associated-domains', ['not-a-service-domain']],
      ['com.apple.developer.nfc.readersession.formats', [42]],
      ['aps-environment', 'enterprise'],
      ['com.apple.developer.ClassKit-environment', 'enterprise'],
      ['com.apple.developer.game-center', 'true'],
      ['com.apple.developer.networking.networkextension', []],
      ['com.apple.developer.wifi-aware', ['publish']],
      ['com.apple.developer.coremedia.hls.low-latency', 'true'],
      ['com.apple.developer.kernel.extended-virtual-addressing', 'true'],
      ['com.apple.developer.user-fonts', ['install-fonts']],
      ['com.apple.developer.applesignin', ['wrong']],
      [
        'com.apple.developer.default-data-protection',
        'NSFileProtectionCompleteUnlessOpenExtra'
      ]
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), entitlements),
      0o755
    )

    expect(
      (await inspectIpa(await ipaOf(tree))).app.capabilities
    ).toBeUndefined()
  })

  it("uses the executable's deployment target when the plist omits MinimumOSVersion", async () => {
    const tree = fixtureAppTree()
    const info = { ...infoAt(tree, '') }
    delete info[MINIMUM_OS_VERSION]
    setFile(tree, 'Info.plist', serializeXmlPlist(info))

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.app.minimumOSVersion).toBe('14.0')
  })

  it('uses the higher of the plist and executable deployment targets', async () => {
    const lowerTree = fixtureAppTree()
    setInfoKey(lowerTree, MINIMUM_OS_VERSION, '12.0')
    const higherTree = fixtureAppTree()
    setInfoKey(higherTree, MINIMUM_OS_VERSION, '15.0')

    const lower = await inspectIpa(await ipaOf(lowerTree))
    const higher = await inspectIpa(await ipaOf(higherTree))

    expect(lower.app.minimumOSVersion).toBe('14.0')
    expect(higher.app.minimumOSVersion).toBe('15.0')
  })

  it('does not let a nested executable raise the main app minimum', async () => {
    const tree = nestedTree()
    setFile(
      tree,
      'Extensions/Kit.appex/Kit',
      withMinimumOs(fileAt(tree, 'Extensions/Kit.appex/Kit'), 26),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.app.minimumOSVersion).toBe('14.0')
  })

  it('reports privacy and capability declarations', async () => {
    const tree = fixtureAppTree()
    setInfoKey(tree, 'NSCameraUsageDescription', 'Scan a pairing code')
    setInfoKey(tree, 'NSLocalNetworkUsageDescription', 'Find devices')
    setInfoKey(tree, 'NSUserTrackingUsageDescription', 'Track the user')
    setInfoKey(tree, 'UIBackgroundModes', ['location', 'fetch', 'location'])
    setInfoKey(tree, 'NSBonjourServices', ['_example._tcp'])
    setInfoKey(tree, 'UISupportedExternalAccessoryProtocols', [
      'com.example.accessory'
    ])
    setInfoKey(tree, 'UIRequiredDeviceCapabilities', {
      arm64: true,
      'bluetooth-le': true,
      magnetometer: false
    })
    setInfoKey(tree, 'CFBundleURLTypes', [
      createDict([['CFBundleURLSchemes', ['example', 'example']]])
    ])
    setInfoKey(
      tree,
      'NSAppTransportSecurity',
      createDict([
        ['NSAllowsArbitraryLoadsForMedia', true],
        ['NSAllowsArbitraryLoadsInWebContent', true],
        ['NSAllowsLocalNetworking', true],
        [
          'NSExceptionDomains',
          createDict([
            [
              'example.test',
              createDict([['NSExceptionAllowsInsecureHTTPLoads', true]])
            ]
          ])
        ]
      ])
    )
    setInfoKey(tree, 'UIFileSharingEnabled', true)
    setInfoKey(tree, 'LSSupportsOpeningDocumentsInPlace', true)
    setFile(
      tree,
      'PrivacyInfo.xcprivacy',
      serializeXmlPlist(
        createDict([
          ['NSPrivacyTracking', true],
          ['NSPrivacyTrackingDomains', ['example.test', 'example.test']],
          [
            'NSPrivacyCollectedDataTypes',
            [
              createDict([
                [
                  'NSPrivacyCollectedDataType',
                  'NSPrivacyCollectedDataTypeUserID'
                ],
                ['NSPrivacyCollectedDataTypeLinked', true],
                [
                  'NSPrivacyCollectedDataTypePurposes',
                  ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
                ]
              ]),
              createDict([
                [
                  'NSPrivacyCollectedDataType',
                  'NSPrivacyCollectedDataTypeUserID'
                ],
                ['NSPrivacyCollectedDataTypeTracking', true],
                [
                  'NSPrivacyCollectedDataTypePurposes',
                  ['NSPrivacyCollectedDataTypePurposeAnalytics']
                ]
              ])
            ]
          ],
          [
            'NSPrivacyAccessedAPITypes',
            [
              createDict([
                [
                  'NSPrivacyAccessedAPIType',
                  'NSPrivacyAccessedAPICategoryUserDefaults'
                ],
                ['NSPrivacyAccessedAPITypeReasons', ['CA92.1']]
              ]),
              createDict([
                [
                  'NSPrivacyAccessedAPIType',
                  'NSPrivacyAccessedAPICategoryUserDefaults'
                ],
                ['NSPrivacyAccessedAPITypeReasons', ['35C9.1']]
              ])
            ]
          ]
        ])
      )
    )

    const inspection = await inspectIpa(await ipaOf(tree))
    expect(inspection.capabilities).toEqual({
      usageDescriptions: [
        {
          key: 'NSCameraUsageDescription',
          explanations: ['Scan a pairing code']
        },
        {
          key: 'NSLocalNetworkUsageDescription',
          explanations: ['Find devices']
        },
        {
          key: 'NSUserTrackingUsageDescription',
          explanations: ['Track the user']
        }
      ],
      backgroundModes: ['fetch', 'location'],
      requiredDeviceCapabilities: ['arm64', 'bluetooth-le'],
      bonjourServices: ['_example._tcp'],
      externalAccessoryProtocols: ['com.example.accessory'],
      applicationQuerySchemes: ['sidestore'],
      urlSchemes: ['example'],
      transportSecurity: {
        allowsArbitraryLoads: false,
        allowsArbitraryLoadsForMedia: true,
        allowsArbitraryLoadsInWebContent: true,
        allowsLocalNetworking: true,
        exceptionDomains: ['example.test'],
        insecureExceptionDomains: ['example.test']
      },
      entitlementKeys: [],
      activeEntitlementKeys: [],
      fileSharingEnabled: true,
      openingDocumentsInPlace: true,
      privacyManifest: {
        valid: true,
        tracking: true,
        trackingDomains: ['example.test'],
        collectedDataTypes: ['NSPrivacyCollectedDataTypeUserID'],
        accessedApiTypes: ['NSPrivacyAccessedAPICategoryUserDefaults'],
        collectedData: [
          {
            type: 'NSPrivacyCollectedDataTypeUserID',
            linked: true,
            tracking: true,
            purposes: [
              'NSPrivacyCollectedDataTypePurposeAnalytics',
              'NSPrivacyCollectedDataTypePurposeAppFunctionality'
            ]
          }
        ],
        accessedApis: [
          {
            type: 'NSPrivacyAccessedAPICategoryUserDefaults',
            reasons: ['35C9.1', 'CA92.1']
          }
        ]
      },
      nestedPrivacyManifests: []
    })
  })

  it('includes permission declarations from provisioned nested bundles', async () => {
    const tree = nestedTree()
    setInfoKey(tree, 'NSCameraUsageDescription', 'Main camera')
    setInfoKeyAt(
      tree,
      'Extensions/Kit.appex',
      'NSMicrophoneUsageDescription',
      'Extension microphone'
    )
    setInfoKeyAt(
      tree,
      'Watch/W.app/PlugIns/X.appex',
      'NSCameraUsageDescription',
      'Watch camera'
    )

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.capabilities.usageDescriptions).toEqual([
      {
        key: 'NSCameraUsageDescription',
        explanations: ['Main camera', 'Watch camera']
      },
      {
        key: 'NSMicrophoneUsageDescription',
        explanations: ['Extension microphone']
      }
    ])
  })

  it('includes active entitlements embedded in provisioned nested executables', async () => {
    const tree = nestedTree()
    setFile(
      tree,
      'Extensions/Kit.appex/Kit',
      await withEntitlements(
        fileAt(tree, 'Extensions/Kit.appex/Kit'),
        createDict([
          ['com.apple.developer.associated-domains', ['applinks:example.com']],
          ['get-task-allow', false]
        ])
      ),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.capabilities.entitlementKeys).toEqual([
      'com.apple.developer.associated-domains',
      'get-task-allow'
    ])
    expect(inspection.capabilities.activeEntitlementKeys).toEqual([
      'com.apple.developer.associated-domains'
    ])
  })

  it('bounds and sanitizes app-provided permission explanations', async () => {
    const tree = fixtureAppTree()
    setInfoKey(
      tree,
      'NSCameraUsageDescription',
      '  Scan\n\u202e pairing\u0000 codes  '
    )
    setInfoKey(tree, 'NSMicrophoneUsageDescription', 'x'.repeat(600))
    setInfoKey(
      tree,
      'NSLocationTemporaryUsageDescriptionDictionary',
      createDict([
        ['SecondPurpose', 'Precise for a while'],
        ['FirstPurpose', 'Precise once']
      ])
    )
    setInfoKey(tree, 'NSPhotoLibraryUsageDescription', 42)
    setInfoKey(tree, 'NSCameraUsageDescription\u202e', 'hidden')

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.capabilities.usageDescriptions).toEqual([
      {
        key: 'NSCameraUsageDescription',
        explanations: ['Scan pairing codes']
      },
      {
        key: 'NSLocationTemporaryUsageDescriptionDictionary',
        explanations: ['Precise once', 'Precise for a while']
      },
      {
        key: 'NSMicrophoneUsageDescription',
        explanations: [`${'x'.repeat(499)}…`]
      },
      { key: 'NSPhotoLibraryUsageDescription', explanations: [] }
    ])
    expect(
      inspection.capabilities.usageDescriptions.some(({ key }) =>
        key.includes('\u202e')
      )
    ).toBe(false)
  })

  it('reports privacy manifests inside nested frameworks and resource bundles', async () => {
    const tree = fixtureAppTree()
    addBundle(tree, 'Frameworks/OpenSSL.framework', [
      ['CFBundleIdentifier', 'org.openssl.framework']
    ])
    addBundle(tree, 'Frameworks/Evil\u202e.framework', [
      ['CFBundleIdentifier', 'com.example.evil']
    ])
    setFile(
      tree,
      'Frameworks/Evil\u202e.framework/PrivacyInfo.xcprivacy',
      serializeXmlPlist(createDict([]))
    )
    setFile(
      tree,
      'Frameworks/OpenSSL.framework/PrivacyInfo.xcprivacy',
      serializeXmlPlist(
        createDict([
          [
            'NSPrivacyAccessedAPITypes',
            [
              createDict([
                [
                  'NSPrivacyAccessedAPIType',
                  'NSPrivacyAccessedAPICategoryFileTimestamp'
                ],
                ['NSPrivacyAccessedAPITypeReasons', ['C617.1']]
              ])
            ]
          ]
        ])
      )
    )

    setFile(
      tree,
      'Frameworks/ResourceOnly.framework/PrivacyInfo.xcprivacy',
      serializeXmlPlist(createDict([]))
    )
    setFile(
      tree,
      'Firebase_FirebaseCrashlytics.bundle/PrivacyInfo.xcprivacy',
      serializeXmlPlist(
        createDict([
          [
            'NSPrivacyCollectedDataTypes',
            [
              createDict([
                [
                  'NSPrivacyCollectedDataType',
                  'NSPrivacyCollectedDataTypeCrashData'
                ],
                ['NSPrivacyCollectedDataTypeLinked', false],
                ['NSPrivacyCollectedDataTypeTracking', false],
                [
                  'NSPrivacyCollectedDataTypePurposes',
                  ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
                ]
              ])
            ]
          ]
        ])
      )
    )

    const inspection = await inspectIpa(await ipaOf(tree))

    expect(inspection.capabilities.privacyManifest).toBeUndefined()
    expect(inspection.capabilities.nestedPrivacyManifests).toEqual([
      {
        valid: true,
        tracking: false,
        trackingDomains: [],
        collectedDataTypes: ['NSPrivacyCollectedDataTypeCrashData'],
        accessedApiTypes: [],
        collectedData: [
          {
            type: 'NSPrivacyCollectedDataTypeCrashData',
            linked: false,
            tracking: false,
            purposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality']
          }
        ],
        accessedApis: [],
        path: 'Firebase_FirebaseCrashlytics.bundle'
      },
      {
        valid: true,
        tracking: false,
        trackingDomains: [],
        collectedDataTypes: [],
        accessedApiTypes: [],
        collectedData: [],
        accessedApis: [],
        path: 'Frameworks/Evil.framework'
      },
      {
        path: 'Frameworks/OpenSSL.framework',
        valid: true,
        tracking: false,
        trackingDomains: [],
        collectedDataTypes: [],
        accessedApiTypes: ['NSPrivacyAccessedAPICategoryFileTimestamp'],
        collectedData: [],
        accessedApis: [
          {
            type: 'NSPrivacyAccessedAPICategoryFileTimestamp',
            reasons: ['C617.1']
          }
        ]
      },
      {
        valid: true,
        tracking: false,
        trackingDomains: [],
        collectedDataTypes: [],
        accessedApiTypes: [],
        collectedData: [],
        accessedApis: [],
        path: 'Frameworks/ResourceOnly.framework'
      }
    ])
  })

  it('bounds and sanitizes hostile capability fact values', async () => {
    const tree = fixtureAppTree()
    setInfoKey(
      tree,
      'UIBackgroundModes',
      Array.from(
        { length: 70 },
        (_, index) => `mode${String(index).padStart(2, '0')}\u202e`
      )
    )
    for (let index = 0; index < 70; index += 1) {
      setInfoKey(
        tree,
        `NSItem${String(index).padStart(2, '0')}UsageDescription`,
        'item access'
      )
    }
    setInfoKey(tree, 'NSBonjourServices', [
      '_good._tcp',
      '_bad\u202e\u200b._tcp'
    ])
    setInfoKey(tree, 'LSApplicationQueriesSchemes', [
      'other-app',
      'x'.repeat(300)
    ])
    setInfoKey(tree, 'CFBundleURLTypes', [
      createDict([['CFBundleURLSchemes', ['example\u202e']]])
    ])
    setInfoKey(
      tree,
      'NSAppTransportSecurity',
      createDict([
        [
          'NSExceptionDomains',
          createDict([
            [
              'example\u202e.test',
              createDict([['NSExceptionAllowsInsecureHTTPLoads', true]])
            ]
          ])
        ]
      ])
    )
    setFile(
      tree,
      'PrivacyInfo.xcprivacy',
      serializeXmlPlist(
        createDict([
          ['NSPrivacyTrackingDomains', ['tracking\u202e.example']],
          [
            'NSPrivacyCollectedDataTypes',
            [
              createDict([
                [
                  'NSPrivacyCollectedDataType',
                  'NSPrivacyCollectedDataTypeUserID\u202e'
                ],
                ['NSPrivacyCollectedDataTypePurposes', ['purpose\u202e']]
              ])
            ]
          ],
          [
            'NSPrivacyAccessedAPITypes',
            [
              createDict([
                [
                  'NSPrivacyAccessedAPIType',
                  'NSPrivacyAccessedAPICategoryFileTimestamp\u202e'
                ],
                ['NSPrivacyAccessedAPITypeReasons', ['reason\u202e']]
              ])
            ]
          ]
        ])
      )
    )
    const hostileEntitlements = createDict([
      ['com.apple.developer.bad\u202e', true],
      ['x'.repeat(300), true]
    ])
    setFile(
      tree,
      'Test',
      await withEntitlements(fileAt(tree, 'Test'), hostileEntitlements),
      0o755
    )

    const inspection = await inspectIpa(await ipaOf(tree))
    const { capabilities } = inspection

    expect(capabilities.usageDescriptions).toHaveLength(64)
    expect(capabilities.backgroundModes).toHaveLength(64)
    expect(capabilities.backgroundModes[0]).toBe('mode00')
    expect(capabilities.bonjourServices).toEqual(['_bad._tcp', '_good._tcp'])
    expect(capabilities.applicationQuerySchemes).toEqual([
      'other-app',
      `${'x'.repeat(255)}…`
    ])
    expect(capabilities.urlSchemes).toEqual(['example'])
    expect(capabilities.transportSecurity.exceptionDomains).toEqual([
      'example.test'
    ])
    expect(capabilities.transportSecurity.insecureExceptionDomains).toEqual([
      'example.test'
    ])
    expect(capabilities.privacyManifest?.trackingDomains).toEqual([
      'tracking.example'
    ])
    expect(capabilities.privacyManifest?.collectedDataTypes).toEqual([
      'NSPrivacyCollectedDataTypeUserID'
    ])
    expect(capabilities.privacyManifest?.accessedApiTypes).toEqual([
      'NSPrivacyAccessedAPICategoryFileTimestamp'
    ])
    expect(capabilities.privacyManifest?.collectedData).toEqual([
      {
        type: 'NSPrivacyCollectedDataTypeUserID',
        linked: null,
        tracking: false,
        purposes: ['purpose']
      }
    ])
    expect(capabilities.privacyManifest?.accessedApis).toEqual([
      {
        type: 'NSPrivacyAccessedAPICategoryFileTimestamp',
        reasons: ['reason']
      }
    ])
    expect(capabilities.activeEntitlementKeys).toContain(
      'com.apple.developer.bad'
    )
    expect(
      capabilities.activeEntitlementKeys.some((key) => key.includes('\u202e'))
    ).toBe(false)
    expect(
      capabilities.activeEntitlementKeys.every((key) => key.length <= 256)
    ).toBe(true)
  })

  it('marks an unreadable privacy manifest invalid without rejecting the IPA', async () => {
    const tree = fixtureAppTree()
    setFile(tree, 'PrivacyInfo.xcprivacy', new Uint8Array([1, 2, 3]))

    const inspection = await inspectIpa(await ipaOf(tree))
    expect(inspection.capabilities.privacyManifest).toEqual({
      valid: false,
      tracking: false,
      trackingDomains: [],
      collectedDataTypes: [],
      accessedApiTypes: [],
      collectedData: [],
      accessedApis: []
    })
  })

  it('reports the declared device families and every slice of a universal executable', async () => {
    const tree = fixtureAppTree()
    setInfoKey(tree, 'UIDeviceFamily', [1, 2])
    setFile(tree, 'Test', readFixture('inputs', 'fat'), 0o755)
    const { app } = await inspectIpa(await ipaOf(tree))
    expect(app.deviceFamilies).toEqual([1, 2])
    expect(app.architectures).toEqual(['arm64', 'arm64e'])
  })

  it('reports a 32-bit-only executable as armv7', async () => {
    const tree = fixtureAppTree()
    setFile(tree, 'Test', asArmv7(fileAt(tree, 'Test')), 0o755)
    expect((await inspectIpa(await ipaOf(tree))).app.architectures).toEqual([
      'armv7'
    ])
  })

  it('refuses an app without a usable Info.plist', async () => {
    const tree = fixtureAppTree()
    tree.delete('Info.plist')
    await expect(inspectIpa(await ipaOf(tree))).rejects.toMatchObject({
      code: ErrorCode.InvalidBundle
    })
  })

  it('refuses an app with a FairPlay-encrypted binary', async () => {
    const tree = fixtureAppTree()
    setFile(tree, 'Test', encrypted(fileAt(tree, 'Test')), 0o755)
    await expect(inspectIpa(await ipaOf(tree))).rejects.toMatchObject({
      code: ErrorCode.EncryptedBinary,
      data: { path: 'Test' }
    })
  })

  it("refuses a nested bundle whose ID is not prefixed by the app's", async () => {
    const tree = nestedTree()
    addBundle(tree, 'Extensions/Kit.appex', [
      ['CFBundleIdentifier', 'com.elsewhere.kit']
    ])
    await expect(inspectIpa(await ipaOf(tree))).rejects.toMatchObject({
      code: ErrorCode.ExtensionPrefix
    })
  })

  it('honours an aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      inspectIpa(await ipaOf(fixtureAppTree()), { signal: controller.signal })
    ).rejects.toThrow()
  })
})
