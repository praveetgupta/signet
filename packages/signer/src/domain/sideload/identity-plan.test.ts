import { describe, expect, it } from 'vitest'

import { planSideloadIdentity } from '@signer/domain/sideload/identity-plan.ts'
import type { IpaInspection } from '@signer/domain/sideload/types.ts'
import { ErrorCode } from '@signet/kernel'

const TEAM = 'ABCDE12345'
const MAIN = 'com.example.app'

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

const inspection = (overrides: Partial<IpaInspection> = {}): IpaInspection => ({
  app: {
    path: 'Payload/Example.app',
    identifier: MAIN,
    name: 'Example',
    version: '1.0',
    deviceFamilies: [1],
    architectures: ['arm64']
  },
  nested: [
    {
      path: 'Extensions/Kit.appex',
      kind: 'appex',
      identifier: `${MAIN}.kit`,
      name: 'Kit'
    },
    {
      path: 'PlugIns/Widget.appex',
      kind: 'appex',
      identifier: `${MAIN}.widget`,
      name: 'Widget'
    },
    {
      path: 'Watch/Watch.app',
      kind: 'watch-app',
      identifier: `${MAIN}.watchkitapp`,
      name: 'Watch'
    }
  ],
  appGroups: [],
  keychainAccessGroups: [],
  altAppGroups: [],
  capabilities: emptyCapabilities,
  ...overrides
})

describe('planSideloadIdentity', () => {
  it('names the main app <orig>.<TEAMID> and keeps every nested suffix, main app first', () => {
    const plan = planSideloadIdentity(inspection(), TEAM)
    expect(plan.newMainBundleId).toBe(`${MAIN}.${TEAM}`)
    expect(plan.bundles).toEqual([
      { identifier: `${MAIN}.${TEAM}`, name: 'Example' },
      { identifier: `${MAIN}.${TEAM}.kit`, name: 'Kit' },
      { identifier: `${MAIN}.${TEAM}.widget`, name: 'Widget' },
      { identifier: `${MAIN}.${TEAM}.watchkitapp`, name: 'Watch' }
    ])
  })

  it('carries increased memory only for executables that actively declare it', () => {
    const plan = planSideloadIdentity(
      inspection({
        app: {
          path: 'Payload/Example.app',
          identifier: MAIN,
          name: 'Example',
          deviceFamilies: [1],
          architectures: ['arm64'],
          activeEntitlementKeys: [
            'com.apple.developer.kernel.increased-debugging-memory-limit',
            'com.apple.developer.kernel.increased-memory-limit',
            'get-task-allow'
          ]
        },
        nested: [
          {
            path: 'Extensions/Kit.appex',
            kind: 'appex',
            identifier: `${MAIN}.kit`,
            name: 'Kit',
            activeEntitlementKeys: []
          },
          {
            path: 'PlugIns/Widget.appex',
            kind: 'appex',
            identifier: `${MAIN}.widget`,
            name: 'Widget',
            activeEntitlementKeys: [
              'com.apple.developer.kernel.increased-memory-limit'
            ]
          }
        ]
      }),
      TEAM
    )

    expect(plan.bundles.map((bundle) => bundle.increasedMemoryLimit)).toEqual([
      true,
      undefined,
      true
    ])
    expect(
      plan.bundles.map((bundle) => bundle.increasedDebuggingMemoryLimit)
    ).toEqual([true, undefined, undefined])
  })

  it('uses a replacement main bundle ID for the app, nested bundles and app group', () => {
    const custom = 'dev.signet.custom'
    const plan = planSideloadIdentity(
      inspection({ appGroups: ['group.com.example.app'] }),
      TEAM,
      custom
    )

    expect(plan.newMainBundleId).toBe(custom)
    expect(plan.bundles.map((bundle) => bundle.identifier)).toEqual([
      custom,
      `${custom}.kit`,
      `${custom}.widget`,
      `${custom}.watchkitapp`
    ])
    expect(plan.appGroup).toBe(`group.${custom}`)
  })

  it('plans no app group when the app declares none', () => {
    const plan = planSideloadIdentity(inspection(), TEAM)
    expect(plan.appGroup).toBeUndefined()
    expect('appGroup' in plan).toBe(false)
    expect(plan.appGroups.size).toBe(0)
  })

  it('maps every declared group (entitlements and ALTAppGroups) to group.<newMainId>', () => {
    const plan = planSideloadIdentity(
      inspection({
        appGroups: ['group.com.example.app', 'group.com.example.shared'],
        altAppGroups: ['group.com.example.app']
      }),
      TEAM
    )
    const group = `group.${MAIN}.${TEAM}`
    expect(plan.appGroup).toBe(group)
    expect([...plan.appGroups]).toEqual([
      ['group.com.example.app', group],
      ['group.com.example.shared', group]
    ])
  })

  it('plans an app group from ALTAppGroups alone', () => {
    expect(
      planSideloadIdentity(inspection({ altAppGroups: ['group.legacy'] }), TEAM)
        .appGroup
    ).toBe(`group.${MAIN}.${TEAM}`)
  })

  it('refuses duplicate bundle identifiers inside one app', () => {
    const duplicated = inspection({
      nested: [
        {
          path: 'PlugIns/One.appex',
          kind: 'appex',
          identifier: `${MAIN}.same`,
          name: 'One'
        },
        {
          path: 'PlugIns/Two.appex',
          kind: 'appex',
          identifier: `${MAIN}.same`,
          name: 'Two'
        }
      ]
    })

    expect(() => planSideloadIdentity(duplicated, TEAM)).toThrow(
      expect.objectContaining({
        code: ErrorCode.DuplicateBundleIds,
        data: { bundleIds: [`${MAIN}.${TEAM}.same`] }
      })
    )
  })

  it('refuses a nested bundle that uses the main identifier', () => {
    const duplicated = inspection({
      nested: [
        {
          path: 'PlugIns/Copy.appex',
          kind: 'appex',
          identifier: MAIN,
          name: 'Copy'
        }
      ]
    })

    expect(() => planSideloadIdentity(duplicated, TEAM)).toThrow(
      expect.objectContaining({
        code: ErrorCode.DuplicateBundleIds,
        data: { bundleIds: [`${MAIN}.${TEAM}`] }
      })
    )
  })

  it("refuses a nested bundle outside the app's ID", () => {
    const stray = inspection({
      nested: [
        {
          path: 'PlugIns/X.appex',
          kind: 'appex',
          identifier: 'com.elsewhere.x',
          name: 'X'
        }
      ]
    })
    expect(() => planSideloadIdentity(stray, TEAM)).toThrow(
      expect.objectContaining({ code: ErrorCode.ExtensionPrefix })
    )
  })
})
