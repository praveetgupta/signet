import { describe, expect, it } from 'vitest'

import type { DeveloperContext } from '@apple/application/developer/context.ts'
import { provisionApp } from '@apple/application/developer/provision.ts'
import type { ProvisionProgress } from '@apple/application/developer/types.ts'
import type { AppId, Team } from '@apple/domain/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import { createDict, type PlistDict } from '@signet/kernel'

const team: Team = { id: 'TEAM1', name: 'Personal Team', isFree: true }
const device = { udid: 'udid-1', name: 'iPhone' }
const mainIdentifier = 'com.example.app.TEAM1'

const appIdEntry = (
  identifier: string,
  id = `id-${identifier}`,
  features: PlistDict = createDict()
): PlistDict =>
  createDict([
    ['appIdId', id],
    ['identifier', identifier],
    ['name', 'Example'],
    ['features', features]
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

type Fixture = {
  readonly ctx: DeveloperContext
  readonly actions: readonly string[]
  readonly enabled: readonly string[]
  readonly featureUpdates: readonly (readonly (readonly [string, unknown])[])[]
  readonly warnings: readonly unknown[]
}

/** A developer context that speaks just enough plist for `provisionApp`, recording the write order. */
const fixture = ({
  existing = [] as readonly AppId[],
  failCapability = false,
  failFeatureUpdate = false
} = {}): Fixture => {
  const actions: string[] = []
  const enabled: string[] = []
  const featureUpdates: (readonly (readonly [string, unknown])[])[] = []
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
              appIdEntry(appId.identifier, appId.id, appId.features)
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
      if (action === 'updateAppId') {
        featureUpdates.push(fields)
        if (failFeatureUpdate) throw new Error('feature refused')
        return createDict()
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
    enableIncreasedMemoryLimit: async (_team, appId) => {
      actions.push(`enable-memory:${appId.identifier}`)
      enabled.push(appId.identifier)
      if (failCapability) throw new Error('refused')
    },
    uncancelledRequest: async () => createDict(),
    uncancelledTeamRequest: async () => createDict()
  }

  return { ctx, actions, enabled, featureUpdates, warnings }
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
  it('enables the capability after creating the App ID and before downloading its profile', async () => {
    const h = fixture()
    const result = await provision(h)

    expect(h.enabled).toEqual([mainIdentifier])
    expect(h.actions).toEqual([
      'listDevices',
      'addDevice',
      'listAppIds',
      'addAppId',
      `enable-memory:${mainIdentifier}`,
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

  it('continues to profiles when Apple refuses the capability', async () => {
    const h = fixture({ failCapability: true })
    const result = await provision(h)

    expect(result.profiles.has(mainIdentifier)).toBe(true)
    expect(h.warnings).toHaveLength(1)
  })

  it('does not request the capability for an app that did not declare it', async () => {
    const h = fixture()
    await provision(h, false)

    expect(h.enabled).toEqual([])
  })

  it('enables declared free-team capabilities before memory and profile download', async () => {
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
      `enable-memory:${mainIdentifier}`,
      'updateAppId',
      'downloadTeamProvisioningProfile'
    ])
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
