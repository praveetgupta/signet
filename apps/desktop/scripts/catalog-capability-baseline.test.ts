import { describe, expect, it } from 'vitest'

import type { CatalogApp } from '@signet/catalog'
import type { IpaInspection } from '@signet/signer'

import {
  auditChannels,
  baselineCatalogProblems,
  baselineCoverageProblems,
  capabilityBaselineFacts,
  containsUnreadableFacts,
  diffCapabilityFacts,
  mutableBaselineChannels
} from './catalog-capability-baseline.ts'

const inspection = (): IpaInspection => ({
  app: {
    path: 'Payload/Example.app',
    identifier: 'com.example.app',
    name: 'Example',
    version: '9.9',
    minimumOSVersion: '15.0',
    deviceFamilies: [2, 1],
    architectures: ['arm64'],
    activeEntitlementKeys: ['com.apple.z', 'com.apple.a'],
    entitlementValues: [
      {
        key: 'com.apple.developer.associated-domains',
        values: ['applinks:example.com']
      }
    ],
    capabilities: [{ kind: 'push-notifications' }]
  },
  nested: [
    {
      path: 'PlugIns/Widget.appex',
      kind: 'appex',
      identifier: 'com.example.app.widget',
      name: 'Widget',
      activeEntitlementKeys: [],
      capabilities: [],
      extensionPoint: 'com.apple.share-services'
    }
  ],
  appGroups: ['group.com.example'],
  keychainAccessGroups: [],
  altAppGroups: [],
  capabilities: {
    usageDescriptions: [
      {
        key: 'NSCameraUsageDescription',
        explanations: ['Scan codes']
      }
    ],
    backgroundModes: ['fetch', 'audio'],
    requiredDeviceCapabilities: ['arm64'],
    bonjourServices: [],
    externalAccessoryProtocols: [],
    applicationQuerySchemes: [],
    urlSchemes: ['example'],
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
  }
})

describe('catalog capability baselines', () => {
  it('creates deterministic compact facts without the app version', () => {
    const facts = capabilityBaselineFacts(inspection())
    const again = capabilityBaselineFacts(inspection())

    expect(facts).toEqual(again)
    expect(JSON.stringify(facts)).not.toContain('9.9')
    expect(facts.bundleId).toBe('com.example.app')
    expect(facts.main).toEqual({
      capabilities: [{ kind: 'push-notifications' }],
      entitlementValues: [
        {
          key: 'com.apple.developer.associated-domains',
          values: ['applinks:example.com']
        }
      ],
      entitlements: ['com.apple.a', 'com.apple.z']
    })
    expect(facts.deviceFamilies).toEqual([1, 2])
    expect(facts.declarations).toMatchObject({
      privacyManifest: 'none',
      fileSharingEnabled: false,
      openingDocumentsInPlace: false
    })
    expect(JSON.stringify(facts)).not.toContain('keychainAccessGroups')
    expect(containsUnreadableFacts({ nested: ['unreadable'] })).toBe(true)
    expect(containsUnreadableFacts(facts)).toBe(false)

    const unsigned = inspection()
    const {
      capabilities: _capabilities,
      entitlementValues: _entitlementValues,
      ...unsignedApp
    } = unsigned.app
    const unsignedFacts = capabilityBaselineFacts({
      ...unsigned,
      app: {
        ...unsignedApp,
        activeEntitlementKeys: []
      }
    })
    expect(unsignedFacts.main).toBeUndefined()
  })

  it('reports capability drift without reporting version-only change as drift', () => {
    const before = capabilityBaselineFacts(inspection())
    const base = inspection()
    const versioned: IpaInspection = {
      ...base,
      app: { ...base.app, version: '10.0' }
    }
    expect(
      diffCapabilityFacts(before, capabilityBaselineFacts(versioned))
    ).toEqual([])

    const changed: IpaInspection = {
      ...base,
      app: { ...base.app, minimumOSVersion: '16.0' },
      capabilities: {
        ...base.capabilities,
        usageDescriptions: [
          ...base.capabilities.usageDescriptions,
          { key: 'NSMicrophoneUsageDescription', explanations: ['Voice input'] }
        ]
      }
    }
    const lines = diffCapabilityFacts(before, capabilityBaselineFacts(changed))

    expect(lines).toContain('~ facts.minimumIos: "15.0" -> "16.0"')
    expect(lines).toContain(
      '+ facts.declarations.permissions: "NSMicrophoneUsageDescription"'
    )

    const domainChanged: IpaInspection = {
      ...base,
      app: {
        ...base.app,
        entitlementValues: [
          {
            key: 'com.apple.developer.associated-domains',
            values: ['applinks:example.com', 'applinks:example.net']
          }
        ]
      }
    }
    expect(
      diffCapabilityFacts(before, capabilityBaselineFacts(domainChanged))
    ).toContain(
      '+ facts.main.entitlementValues["com.apple.developer.associated-domains"].values: "applinks:example.net"'
    )

    const widget = base.nested[0]
    if (!widget) throw new Error('fixture nested bundle missing')
    const extensionPointChanged: IpaInspection = {
      ...base,
      nested: [
        {
          ...widget,
          extensionPoint: 'com.apple.ar.viewer'
        }
      ]
    }
    expect(
      diffCapabilityFacts(
        before,
        capabilityBaselineFacts(extensionPointChanged)
      )
    ).toContain(
      '~ facts.nested["PlugIns/Widget.appex"].extensionPoint: "com.apple.share-services" -> "com.apple.ar.viewer"'
    )
  })

  it('requires baselines for checksumless channels and audits the recommendation too', () => {
    const app = {
      id: 'example',
      name: 'Example',
      bundleId: 'com.example.app',
      kind: 'app',
      channels: {
        stable: {
          github: { repo: 'owner/example', asset: 'Example.ipa' }
        },
        nightly: {
          github: {
            repo: 'owner/example',
            tag: 'nightly',
            asset: 'Example.ipa'
          },
          sha256: '0'.repeat(64)
        }
      }
    } as CatalogApp

    expect(mutableBaselineChannels(app)).toEqual(['stable'])
    expect(auditChannels(app)).toEqual(['stable'])

    const mutableNightly = {
      ...app,
      channels: {
        ...app.channels,
        nightly: {
          github: {
            repo: 'owner/example',
            tag: 'nightly',
            asset: 'Example.ipa'
          }
        }
      }
    } as CatalogApp
    expect(auditChannels(mutableNightly)).toEqual(['stable', 'nightly'])
  })

  it('checks exact-artifact baselines against catalog identity requirements', () => {
    const app = {
      id: 'example',
      name: 'Example',
      bundleId: 'com.example.app',
      minimumIos: '15.0',
      kind: 'app',
      channels: {
        stable: {
          github: { repo: 'owner/example', asset: 'Example.ipa' }
        }
      }
    } as CatalogApp
    const baseline = { facts: capabilityBaselineFacts(inspection()) }

    expect(baselineCatalogProblems(app, baseline)).toEqual([])
    expect(
      baselineCatalogProblems(
        { ...app, bundleId: 'com.example.other', minimumIos: '14.0' },
        baseline
      )
    ).toEqual([
      'bundle id catalog=com.example.other baseline=com.example.app',
      'minimum iOS catalog=14.0 baseline=15.0'
    ])
    expect(baselineCatalogProblems(app, { facts: {} })).toEqual([
      'bundle id catalog=com.example.app baseline=missing',
      'baseline MinimumOSVersion missing',
      'baseline architectures lack arm64'
    ])
  })

  it('reports missing and stale baseline coverage', () => {
    const app = {
      id: 'example',
      name: 'Example',
      bundleId: 'com.example.app',
      kind: 'app',
      channels: {
        stable: {
          github: { repo: 'owner/example', asset: 'Example.ipa' }
        }
      }
    } as CatalogApp
    const manifest = { version: 1 as const, apps: [app] }

    expect(
      baselineCoverageProblems(manifest, { version: 1, apps: {} })
    ).toEqual(['example stable: missing reviewed capability baseline'])
    expect(
      baselineCoverageProblems(manifest, {
        version: 1,
        apps: {
          example: {
            stable: { reviewedAt: '2026-12-14', facts: {} },
            nightly: { reviewedAt: '2026-12-14', facts: {} }
          },
          removed: {
            stable: { reviewedAt: '2026-12-14', facts: {} }
          }
        }
      })
    ).toEqual([
      'example nightly: baseline does not belong to an audited catalog channel',
      'removed stable: baseline does not belong to an audited catalog channel'
    ])
  })
})
