import { describe, expect, it } from 'vitest'

import type { DeveloperContext } from '@apple/application/developer/context.ts'
import { provisionApp } from '@apple/application/developer/provision.ts'
import type {
  BundleRequest,
  ProvisionProgress
} from '@apple/application/developer/types.ts'
import type { AppId, AppIdV1Capability, Team } from '@apple/domain/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import {
  compact,
  createDict,
  type PlistDict,
  type PlistValue
} from '@signet/kernel'

const team: Team = { id: 'TEAM1', name: 'Personal Team', isFree: true }
const device = { udid: 'udid-1', name: 'iPhone' }
const mainIdentifier = 'com.example.app.TEAM1'

const appIdEntry = (
  identifier: string,
  id = `id-${identifier}`,
  features: PlistDict = createDict(),
  enabledFeatures?: readonly string[]
): PlistDict =>
  createDict([
    ['appIdId', id],
    ['identifier', identifier],
    ['name', 'Example'],
    ['features', features],
    ...(enabledFeatures ? [['enabledFeatures', enabledFeatures] as const] : [])
  ])

const profileResponse = (appId: AppId): PlistDict =>
  createDict([
    [
      'provisioningProfile',
      createDict([
        ['provisioningProfileId', `profile-${appId.id}`],
        ['UUID', `uuid-${appId.id}`],
        ['name', 'iOS Team Provisioning Profile'],
        ['encodedProfile', new Uint8Array([1, 2, 3])],
        ['dateExpire', new Date('2027-01-01T00:00:00Z')],
        ['appIdId', appId.id]
      ])
    ]
  ])

const updatedAppIdResponse = (
  appIds: readonly AppId[],
  fields: readonly (readonly [string, PlistValue])[]
): PlistDict => {
  const id = String(fields.find(([key]) => key === 'appIdId')?.[1])
  const appId = appIds.find((entry) => entry.id === id)
  if (!appId) throw new Error(`unknown App ID ${id}`)
  const enabled = new Set(appId.enabledFeatures ?? [])
  const features = new Map(Object.entries(appId.features))
  for (const [key, value] of fields.slice(1)) {
    features.set(key, value)
    enabled.add(key)
  }

  return createDict([
    [
      'appId',
      appIdEntry(appId.identifier, appId.id, createDict([...features]), [
        ...enabled
      ])
    ]
  ])
}

type Fixture = {
  readonly ctx: DeveloperContext
  readonly actions: readonly string[]
  readonly enabled: readonly string[]
  readonly featureUpdates: readonly (readonly (readonly [string, unknown])[])[]
  readonly capabilityCreates: readonly (readonly [string, string])[]
  readonly capabilitySettings: readonly (readonly unknown[] | undefined)[]
  readonly capabilityUpdates: readonly (readonly [
    string,
    readonly unknown[] | undefined
  ])[]
  readonly relationshipWrites: readonly (
    | readonly AppIdV1Capability[]
    | undefined
  )[]
  readonly relationshipCapabilities: readonly (readonly string[])[]
  readonly warnings: readonly unknown[]
}

/** A developer context that speaks just enough plist for `provisionApp`, recording the write order. */
const fixture = ({
  existing = [] as readonly AppId[],
  v1Capabilities = {} as Readonly<Record<string, readonly AppIdV1Capability[]>>,
  failCapability = false,
  failFeatureUpdate = false,
  failV1CapabilityState = false,
  capabilityError = new Error('refused'),
  v1CapabilityStateError = new Error('state unavailable')
} = {}): Fixture => {
  const actions: string[] = []
  const enabled: string[] = []
  const featureUpdates: (readonly (readonly [string, unknown])[])[] = []
  const capabilityCreates: [string, string][] = []
  const capabilitySettings: (readonly unknown[] | undefined)[] = []
  const capabilityUpdates: [string, readonly unknown[] | undefined][] = []
  const relationshipWrites: (readonly AppIdV1Capability[] | undefined)[] = []
  const relationshipCapabilities: (readonly string[])[] = []
  const warnings: unknown[] = []
  const createdAppIds: AppId[] = []
  const deps = {
    clock: { now: () => new Date('2026-12-13T00:00:00Z') },
    logger: {
      debug: () => {},
      info: () => {},
      warn: (_message: string, data?: unknown) => warnings.push(data),
      error: () => {}
    }
  } as unknown as AppleDeps
  const ctx: DeveloperContext = {
    deps,
    request: async () => createDict(),
    teamRequest: async (_team, action, fields = []) => {
      actions.push(action)
      if (action === 'listDevices') return createDict([['devices', []]])
      if (action === 'addDevice')
        return createDict([
          [
            'device',
            createDict([
              ['deviceNumber', device.udid],
              ['name', device.name]
            ])
          ]
        ])
      if (action === 'listAppIds')
        return createDict([
          [
            'appIds',
            existing.map((appId) =>
              appIdEntry(
                appId.identifier,
                appId.id,
                appId.features,
                appId.enabledFeatures
              )
            )
          ],
          ['maxQuantity', 10],
          ['availableQuantity', 10]
        ])
      if (action === 'addAppId') {
        const identifier = String(
          fields.find(([key]) => key === 'identifier')?.[1]
        )
        const created: AppId = {
          id: `created-${createdAppIds.length + 1}`,
          identifier,
          name: 'Example',
          features: createDict()
        }
        createdAppIds.push(created)

        return createDict([['appId', appIdEntry(identifier, created.id)]])
      }
      if (action === 'listApplicationGroups')
        return createDict([['applicationGroupList', []]])
      if (action === 'addApplicationGroup')
        return createDict([
          [
            'applicationGroup',
            createDict([
              ['applicationGroup', 'group-1'],
              [
                'identifier',
                String(fields.find(([key]) => key === 'identifier')?.[1])
              ],
              ['name', 'Group']
            ])
          ]
        ])
      if (action === 'updateAppId') {
        featureUpdates.push(fields)
        if (failFeatureUpdate) throw new Error('feature refused')
        return updatedAppIdResponse([...existing, ...createdAppIds], fields)
      }
      if (action === 'downloadTeamProvisioningProfile') {
        const id = String(fields.find(([key]) => key === 'appIdId')?.[1])
        const appId = [...existing, ...createdAppIds].find(
          (entry) => entry.id === id
        )
        if (!appId) throw new Error(`unknown App ID ${id}`)
        return profileResponse(appId)
      }
      return createDict()
    },
    skip: () => () => {},
    enableRelationshipCapabilities: async (
      _team,
      appId,
      capabilityIds,
      preserved
    ) => {
      actions.push(`enable-relationship:${appId.identifier}`)
      enabled.push(appId.identifier)
      relationshipCapabilities.push([...capabilityIds])
      relationshipWrites.push(preserved)
      if (failCapability) throw capabilityError
    },
    enableBundleIdCapability: async (_team, appId, capabilityId, settings) => {
      actions.push(`enable-capability:${capabilityId}:${appId.identifier}`)
      capabilityCreates.push([appId.identifier, capabilityId])
      capabilitySettings.push(settings)
      if (failCapability) throw capabilityError
    },
    listBundleIdCapabilities: async (_team, appId) => {
      actions.push(`list-capabilities:${appId.identifier}`)
      if (failV1CapabilityState) throw v1CapabilityStateError
      return v1Capabilities[appId.identifier] ?? []
    },
    updateBundleIdCapability: async (_team, capability, settings) => {
      actions.push(`update-capability:${capability.capabilityType}`)
      capabilityUpdates.push([capability.capabilityType, settings])
      if (failCapability) throw capabilityError
    },
    uncancelledRequest: async () => createDict(),
    uncancelledTeamRequest: async () => createDict()
  }

  return {
    ctx,
    actions,
    enabled,
    featureUpdates,
    capabilityCreates,
    capabilitySettings,
    capabilityUpdates,
    relationshipWrites,
    relationshipCapabilities,
    warnings
  }
}

const provision = async (fixtureValue: Fixture, increasedMemoryLimit = true) =>
  provisionApp(fixtureValue.ctx, {
    team,
    device,
    bundles: [
      { identifier: mainIdentifier, name: 'Example', increasedMemoryLimit }
    ]
  })

describe('provisionApp increased memory capability', () => {
  const provisionBundle = async (
    fixtureValue: Fixture,
    bundle: {
      readonly increasedMemoryLimit?: boolean
      readonly increasedDebuggingMemoryLimit?: boolean
      readonly capabilities?: BundleRequest['capabilities']
    },
    teamValue: Team = team
  ) =>
    provisionApp(fixtureValue.ctx, {
      team: teamValue,
      device,
      bundles: [
        compact({ identifier: mainIdentifier, name: 'Example', ...bundle })
      ]
    })

  it('enables the capability after creating the App ID and before downloading its profile', async () => {
    const h = fixture()
    const result = await provision(h)

    expect(h.enabled).toEqual([mainIdentifier])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      'addAppId',
      `enable-relationship:${mainIdentifier}`,
      'downloadTeamProvisioningProfile'
    ])
    expect(result.profiles.get(mainIdentifier)).toEqual(
      new Uint8Array([1, 2, 3])
    )
  })

  it('skips the PATCH when Apple already lists the feature as enabled', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict([['increasedMemoryLimit', true]])
        }
      ]
    })
    await provision(h)

    expect(h.enabled).toEqual([])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      'downloadTeamProvisioningProfile'
    ])
  })

  it('skips the PATCH when the v1 relationship already has the memory capability', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      v1Capabilities: {
        [mainIdentifier]: [
          {
            id: 'cap-memory',
            capabilityType: 'INCREASED_MEMORY_LIMIT',
            settings: []
          }
        ]
      }
    })
    await provision(h)

    expect(h.enabled).toEqual([])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      `list-capabilities:${mainIdentifier}`,
      'downloadTeamProvisioningProfile'
    ])
  })

  it('echoes existing v1 capabilities in the memory relationship PATCH', async () => {
    const preserved = [
      {
        id: 'cap-signin',
        capabilityType: 'APPLE_ID_AUTH',
        settings: [
          {
            key: 'APPLE_ID_AUTH_APP_CONSENT',
            options: [{ key: 'PRIMARY_APP_CONSENT' }]
          }
        ]
      }
    ]
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      v1Capabilities: { [mainIdentifier]: preserved }
    })
    await provision(h)

    expect(h.enabled).toEqual([mainIdentifier])
    expect(h.relationshipWrites).toEqual([preserved])
    expect(h.actions).toContain(`list-capabilities:${mainIdentifier}`)
  })

  it('continues to profiles when Apple refuses the capability', async () => {
    const h = fixture({ failCapability: true })
    const result = await provision(h)

    expect(result.profiles.has(mainIdentifier)).toBe(true)
    expect(h.warnings).toHaveLength(1)
  })

  it('does not PATCH memory capabilities when existing state cannot be read', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      failV1CapabilityState: true
    })
    await provision(h)

    expect(h.enabled).toEqual([])
    expect(h.relationshipCapabilities).toEqual([])
    expect(h.actions).not.toContain(`enable-relationship:${mainIdentifier}`)
  })

  it('stops provisioning when cancellation interrupts the capability-state read', async () => {
    const cancellation = Object.assign(new Error('cancelled'), {
      name: 'AbortError'
    })
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      failV1CapabilityState: true,
      v1CapabilityStateError: cancellation
    })

    await expect(provision(h)).rejects.toBe(cancellation)
  })

  it('stops provisioning when cancellation happens before the memory write', async () => {
    const cancellation = Object.assign(new Error('cancelled'), {
      name: 'AbortError'
    })
    const h = fixture({ failCapability: true, capabilityError: cancellation })

    await expect(provision(h)).rejects.toBe(cancellation)
  })

  it('does not request the capability for an app that did not declare it', async () => {
    const h = fixture()
    await provision(h, false)

    expect(h.enabled).toEqual([])
  })

  it('requests ordinary and debugging memory in one relationship write for a paid team', async () => {
    const h = fixture()
    await provisionBundle(
      h,
      {
        increasedMemoryLimit: true,
        increasedDebuggingMemoryLimit: true
      },
      { ...team, isFree: false }
    )

    expect(h.enabled).toEqual([mainIdentifier])
    expect(h.relationshipCapabilities).toEqual([
      ['INCREASED_MEMORY_LIMIT', 'INCREASED_MEMORY_LIMIT_DEBUGGING']
    ])
    expect(
      h.actions.filter((action) => action.startsWith('enable-relationship:'))
    ).toHaveLength(1)
  })

  it('skips debugging memory for a free team without skipping ordinary memory', async () => {
    const h = fixture()
    await provisionBundle(h, {
      increasedMemoryLimit: true,
      increasedDebuggingMemoryLimit: true
    })

    expect(h.relationshipCapabilities).toEqual([['INCREASED_MEMORY_LIMIT']])
  })

  it('does not turn debugging memory into an ordinary capability create', async () => {
    const h = fixture()
    await provisionBundle(
      h,
      { increasedDebuggingMemoryLimit: true },
      { ...team, isFree: false }
    )

    expect(h.relationshipCapabilities).toEqual([
      ['INCREASED_MEMORY_LIMIT_DEBUGGING']
    ])
    expect(h.capabilityCreates).toEqual([])
  })

  it('requests sustained execution through the relationship write for a paid team', async () => {
    const h = fixture()
    await provisionBundle(
      h,
      { capabilities: [{ kind: 'sustained-execution' }] },
      { ...team, isFree: false }
    )

    expect(h.relationshipCapabilities).toEqual([['SUSTAINED_EXECUTION']])
    expect(h.capabilityCreates).toEqual([])
  })

  it('skips sustained execution for a free team', async () => {
    const h = fixture()
    await provisionBundle(h, {
      capabilities: [{ kind: 'sustained-execution' }]
    })

    expect(h.enabled).toEqual([])
    expect(h.relationshipCapabilities).toEqual([])
  })

  it('combines memory and sustained execution in one relationship write', async () => {
    const h = fixture()
    await provisionBundle(
      h,
      {
        increasedMemoryLimit: true,
        capabilities: [{ kind: 'sustained-execution' }]
      },
      { ...team, isFree: false }
    )

    expect(h.relationshipCapabilities).toEqual([
      ['INCREASED_MEMORY_LIMIT', 'SUSTAINED_EXECUTION']
    ])
    expect(
      h.actions.filter((action) => action.startsWith('enable-relationship:'))
    ).toHaveLength(1)
  })

  it('skips the relationship PATCH when sustained execution already exists', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      v1Capabilities: {
        [mainIdentifier]: [
          {
            id: 'cap-sustained',
            capabilityType: 'SUSTAINED_EXECUTION',
            settings: []
          }
        ]
      }
    })
    await provisionBundle(
      h,
      { capabilities: [{ kind: 'sustained-execution' }] },
      { ...team, isFree: false }
    )

    expect(h.enabled).toEqual([])
    expect(h.relationshipCapabilities).toEqual([])
  })

  it('skips the memory PATCH when ordinary and debugging memory already exist', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      v1Capabilities: {
        [mainIdentifier]: [
          {
            id: 'cap-memory',
            capabilityType: 'INCREASED_MEMORY_LIMIT',
            settings: []
          },
          {
            id: 'cap-debug-memory',
            capabilityType: 'INCREASED_MEMORY_LIMIT_DEBUGGING',
            settings: []
          }
        ]
      }
    })
    await provisionBundle(
      h,
      {
        increasedMemoryLimit: true,
        increasedDebuggingMemoryLimit: true
      },
      { ...team, isFree: false }
    )

    expect(h.enabled).toEqual([])
    expect(h.relationshipCapabilities).toEqual([])
  })

  it('enables legacy capabilities before memory and profile download', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: true,
          capabilities: [
            { kind: 'healthkit' },
            { kind: 'homekit' },
            { kind: 'inter-app-audio' },
            { kind: 'wireless-accessory-configuration' },
            { kind: 'data-protection', level: 'unless-open' }
          ]
        }
      ]
    })

    expect(h.featureUpdates).toEqual([
      [
        ['appIdId', 'created-1'],
        ['HK421J6T7P', true],
        ['homeKit', true],
        ['IAD53UNK2F', true],
        ['WC421J6T7P', true],
        ['dataProtection', 'unlessopen']
      ]
    ])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      'addAppId',
      'updateAppId',
      `enable-relationship:${mainIdentifier}`,
      'downloadTeamProvisioningProfile'
    ])
  })

  it('does not request paid-team capabilities for a free team', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [
            { kind: 'healthkit' },
            { kind: 'push-notifications' },
            { kind: 'associated-domains' },
            { kind: 'siri' },
            { kind: 'wifi-aware' },
            { kind: 'low-latency-hls' },
            { kind: 'extended-virtual-addressing' },
            { kind: 'user-fonts' }
          ]
        }
      ]
    })

    expect(h.featureUpdates).toEqual([
      [
        ['appIdId', 'created-1'],
        ['HK421J6T7P', true]
      ]
    ])
    expect(h.capabilityCreates).toEqual([])
  })

  it('requests declared paid-team capabilities for a paid team', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [
            { kind: 'healthkit' },
            { kind: 'push-notifications' },
            { kind: 'associated-domains' },
            { kind: 'siri' },
            { kind: 'multipath' },
            { kind: 'nfc-tag-reading' },
            { kind: 'hotspot' },
            { kind: 'access-wifi-information' },
            { kind: 'autofill-credential-provider' },
            { kind: 'game-center' },
            { kind: 'network-extensions' },
            { kind: 'personal-vpn' },
            { kind: 'classkit' },
            { kind: 'sign-in-with-apple' },
            { kind: 'wifi-aware' },
            { kind: 'low-latency-hls' },
            { kind: 'extended-virtual-addressing' },
            { kind: 'user-fonts' }
          ]
        }
      ]
    })

    expect(h.featureUpdates).toEqual([
      [
        ['appIdId', 'created-1'],
        ['HK421J6T7P', true]
      ]
    ])
    expect(h.capabilityCreates).toEqual([
      [mainIdentifier, 'PUSH_NOTIFICATIONS'],
      [mainIdentifier, 'ASSOCIATED_DOMAINS'],
      [mainIdentifier, 'SIRIKIT'],
      [mainIdentifier, 'MULTIPATH'],
      [mainIdentifier, 'NFC_TAG_READING'],
      [mainIdentifier, 'HOT_SPOT'],
      [mainIdentifier, 'ACCESS_WIFI_INFORMATION'],
      [mainIdentifier, 'AUTOFILL_CREDENTIAL_PROVIDER'],
      [mainIdentifier, 'GAME_CENTER'],
      [mainIdentifier, 'NETWORK_EXTENSIONS'],
      [mainIdentifier, 'PERSONAL_VPN'],
      [mainIdentifier, 'CLASSKIT'],
      [mainIdentifier, 'APPLE_ID_AUTH'],
      [mainIdentifier, 'WIFI_AWARE'],
      [mainIdentifier, 'COREMEDIA_HLS_LOW_LATENCY'],
      [mainIdentifier, 'EXTENDED_VIRTUAL_ADDRESSING'],
      [mainIdentifier, 'FONT_INSTALLATION']
    ])
    expect(h.capabilitySettings.at(-5)).toEqual([
      {
        key: 'APPLE_ID_AUTH_APP_CONSENT',
        options: [{ key: 'PRIMARY_APP_CONSENT' }]
      }
    ])
  })

  it('stops provisioning when cancellation happens before a capability write', async () => {
    const cancellation = Object.assign(new Error('cancelled'), {
      name: 'AbortError'
    })
    const h = fixture({ failCapability: true, capabilityError: cancellation })

    await expect(
      provisionApp(h.ctx, {
        team: { ...team, isFree: false, type: 'Individual' },
        device,
        bundles: [
          {
            identifier: mainIdentifier,
            name: 'Example',
            increasedMemoryLimit: false,
            capabilities: [{ kind: 'push-notifications' }]
          }
        ]
      })
    ).rejects.toBe(cancellation)
  })

  it('keeps provisioning when paid-team capability writes are refused', async () => {
    const h = fixture({ failCapability: true })
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [{ kind: 'push-notifications' }, { kind: 'siri' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([
      [mainIdentifier, 'PUSH_NOTIFICATIONS'],
      [mainIdentifier, 'SIRIKIT']
    ])
    expect(h.warnings).toHaveLength(2)
    expect(h.actions.at(-1)).toBe('downloadTeamProvisioningProfile')
  })

  it('skips paid-team capabilities already present on a reused App ID', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict(),
          enabledFeatures: ['push', 'ASSOCIATED_DOMAINS']
        }
      ]
    })
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [
            { kind: 'push-notifications' },
            { kind: 'associated-domains' },
            { kind: 'siri' }
          ]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([[mainIdentifier, 'SIRIKIT']])
  })

  it('skips a v1 capability whose existing settings already match', async () => {
    const settings = [
      {
        key: 'APPLE_ID_AUTH_APP_CONSENT',
        options: [{ key: 'PRIMARY_APP_CONSENT' }]
      }
    ]
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      v1Capabilities: {
        [mainIdentifier]: [
          { id: 'cap-signin', capabilityType: 'APPLE_ID_AUTH', settings }
        ]
      }
    })
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [{ kind: 'sign-in-with-apple' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([])
    expect(h.capabilityUpdates).toEqual([])
  })

  it('updates a v1 capability whose existing settings do not match', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict(),
          enabledFeatures: ['APPLE_ID_AUTH']
        }
      ],
      v1Capabilities: {
        [mainIdentifier]: [
          { id: 'cap-signin', capabilityType: 'APPLE_ID_AUTH', settings: [] }
        ]
      }
    })
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [{ kind: 'sign-in-with-apple' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([])
    expect(h.capabilityUpdates).toEqual([
      [
        'APPLE_ID_AUTH',
        [
          {
            key: 'APPLE_ID_AUTH_APP_CONSENT',
            options: [{ key: 'PRIMARY_APP_CONSENT' }]
          }
        ]
      ]
    ])
  })

  it('requests Group Activities as an ordinary v1 capability for a paid team', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'group-activities' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([[mainIdentifier, 'GROUP_ACTIVITIES']])
    expect(h.relationshipCapabilities).toEqual([])
  })

  it('skips Group Activities for a free team', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'group-activities' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([])
    expect(h.relationshipCapabilities).toEqual([])
  })

  it('falls back to a create when v1 capability state cannot be read', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict()
        }
      ],
      failV1CapabilityState: true
    })
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: false,
          capabilities: [{ kind: 'push-notifications' }]
        }
      ]
    })

    expect(h.capabilityCreates).toEqual([
      [mainIdentifier, 'PUSH_NOTIFICATIONS']
    ])
    expect(h.warnings).toHaveLength(1)
  })

  it('skips legacy capability updates already present on a reused App ID', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict([
            ['HK421J6T7P', true],
            ['dataProtection', 'complete']
          ])
        }
      ]
    })
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [
            { kind: 'healthkit' },
            { kind: 'data-protection', level: 'complete' }
          ]
        }
      ]
    })

    expect(h.featureUpdates).toEqual([])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      'downloadTeamProvisioningProfile'
    ])
  })

  it('preserves existing legacy feature state while omitting the v1 memory feature', async () => {
    const h = fixture({
      existing: [
        {
          id: 'existing-1',
          identifier: mainIdentifier,
          name: 'Example',
          features: createDict([
            ['push', true],
            ['increasedMemoryLimit', true]
          ]),
          enabledFeatures: ['push', 'increasedMemoryLimit']
        }
      ]
    })
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'healthkit' }]
        }
      ]
    })

    expect(h.featureUpdates).toEqual([
      [
        ['appIdId', 'existing-1'],
        ['push', true],
        ['HK421J6T7P', true]
      ]
    ])
  })

  it('keeps newly enabled legacy features in the later app-group update', async () => {
    const h = fixture()
    await provisionApp(h.ctx, {
      team,
      device,
      appGroup: 'group.com.example',
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'healthkit' }]
        }
      ]
    })

    expect(h.featureUpdates).toHaveLength(2)
    expect(h.featureUpdates[0]).toEqual([
      ['appIdId', 'created-1'],
      ['HK421J6T7P', true]
    ])
    expect(h.featureUpdates[1]).toEqual([
      ['appIdId', 'created-1'],
      ['HK421J6T7P', true],
      ['APG3427HIY', true]
    ])
  })

  it('continues to profiles when Apple refuses a legacy capability update', async () => {
    const h = fixture({ failFeatureUpdate: true })
    const result = await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'healthkit' }]
        }
      ]
    })

    expect(result.profiles.has(mainIdentifier)).toBe(true)
    expect(h.warnings).toHaveLength(1)
  })

  it('counts legacy feature updates as App ID provisioning requests', async () => {
    const h = fixture()
    const progress: ProvisionProgress[] = []
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'healthkit' }]
        }
      ],
      onProgress: (event) => progress.push(event)
    })

    expect(progress.filter((event) => event.task === 'app-ids')).toEqual([
      { task: 'app-ids', done: 1, total: 2, fraction: 3 / 5 },
      { task: 'app-ids', done: 2, total: 2, fraction: 4 / 5 }
    ])
    expect(progress.at(-1)?.fraction).toBe(1)
  })

  it('counts free and paid capability groups as separate writes', async () => {
    const h = fixture()
    const progress: ProvisionProgress[] = []
    await provisionApp(h.ctx, {
      team: { ...team, isFree: false, type: 'Individual' },
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          capabilities: [{ kind: 'healthkit' }, { kind: 'push-notifications' }]
        }
      ],
      onProgress: (event) => progress.push(event)
    })

    expect(
      progress
        .filter((event) => event.task === 'app-ids')
        .map(({ done, total }) => [done, total])
    ).toEqual([
      [1, 3],
      [2, 3],
      [3, 3]
    ])
  })

  it('counts capability writes as App ID provisioning requests', async () => {
    const h = fixture()
    const progress: ProvisionProgress[] = []
    await provisionApp(h.ctx, {
      team,
      device,
      bundles: [
        {
          identifier: mainIdentifier,
          name: 'Example',
          increasedMemoryLimit: true
        }
      ],
      onProgress: (event) => progress.push(event)
    })

    expect(progress.filter((event) => event.task === 'app-ids')).toEqual([
      { task: 'app-ids', done: 1, total: 2, fraction: 3 / 5 },
      { task: 'app-ids', done: 2, total: 2, fraction: 4 / 5 }
    ])
    expect(progress.at(-1)?.fraction).toBe(1)
  })
})
