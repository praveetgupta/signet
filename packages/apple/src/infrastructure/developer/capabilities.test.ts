import { describe, expect, it } from 'vitest'

import { resolveAppleDeps } from '@apple/deps.ts'
import type { AnisetteData, AppId, Team } from '@apple/domain/types.ts'
import {
  developerApiUrl,
  enableBundleIdCapability,
  enableRelationshipCapabilities,
  listBundleIdCapabilities,
  updateBundleIdCapability
} from '@apple/infrastructure/developer/capabilities.ts'
import { ErrorCode, type HttpRequest } from '@signet/kernel'

const team: Team = { id: 'TEAM1', name: 'Personal Team', isFree: true }
const appId: AppId = {
  id: 'ABC123',
  identifier: 'com.example.app.TEAM1',
  name: 'Example',
  features: {}
}
const anisette: AnisetteData = {
  headers: {
    'X-Apple-I-MD': 'md',
    'X-Apple-I-MD-M': 'mdm',
    'X-Apple-I-MD-RINFO': 'rinfo',
    'X-Apple-I-TimeZone': 'UTC',
    'X-Mme-Device-Id': 'device-id'
  },
  identity: { clientInfo: '<client>', userAgent: 'agent' },
  server: 'test',
  serverAddress: 'https://ani.test'
}

const bytes = (text: string) => new TextEncoder().encode(text)
const stream = (body: Uint8Array) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(body)
      controller.close()
    }
  })

const recordingDeps = (
  answer: unknown = { data: { type: 'bundleIds', id: 'ABC123' } },
  status = 200,
  config: Parameters<typeof resolveAppleDeps>[0]['config'] = {}
) => {
  const sent: HttpRequest[] = []
  const deps = resolveAppleDeps({
    http: {
      request: async (request) => {
        sent.push(request)
        const body =
          answer instanceof Uint8Array ? answer : bytes(JSON.stringify(answer))

        return { status, headers: {}, body: stream(body) }
      }
    },
    webSocket: () => {
      throw new Error('unused')
    },
    secrets: {
      get: async () => undefined,
      set: async () => {},
      delete: async () => {}
    },
    config
  })
  const options = {
    anisette: async () => anisette,
    auth: async () => ({ token: 'gs-token', adsid: 'adsid-1' })
  }

  return { deps, options, sent }
}

describe('developer services v1 capabilities', () => {
  it('builds resource URLs from the configured v1 base', () => {
    const { deps } = recordingDeps()
    expect(developerApiUrl(deps, 'bundleIds/ABC123')).toBe(
      'https://developerservices2.apple.com/services/v1/bundleIds/ABC123'
    )
  })

  it('sends the Xcode-shaped increased-memory PATCH with full anisette headers', async () => {
    const { deps, options, sent } = recordingDeps()
    await enableRelationshipCapabilities(deps, options, team, appId, [
      'INCREASED_MEMORY_LIMIT'
    ])
    const request = sent[0] as HttpRequest

    expect(request.method).toBe('PATCH')
    expect(request.url).toBe(
      'https://developerservices2.apple.com/services/v1/bundleIds/ABC123'
    )
    expect(request.headers).toMatchObject({
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
      'Accept-Language': 'en-us',
      'User-Agent': 'Xcode',
      'X-Mme-Client-Info': '<client>',
      'X-Apple-App-Info': 'com.apple.gs.xcode.auth',
      'X-Xcode-Version': '27.0 (27A5218g)',
      'X-Apple-I-Identity-Id': 'adsid-1',
      'X-Apple-GS-Token': 'gs-token',
      'X-Apple-I-Locale': 'en_US',
      'X-Apple-I-MD': 'md',
      'X-Apple-I-MD-M': 'mdm',
      'X-Apple-I-TimeZone': 'UTC'
    })
    expect(JSON.parse(String(request.body))).toEqual({
      data: {
        id: 'ABC123',
        type: 'bundleIds',
        attributes: {
          name: 'Example',
          identifier: 'com.example.app.TEAM1',
          teamId: 'TEAM1',
          seedId: 'TEAM1',
          bundleType: 'bundle',
          hasExclusiveManagedCapabilities: false
        },
        relationships: {
          bundleIdCapabilities: {
            data: [
              {
                type: 'bundleIdCapabilities',
                attributes: { enabled: true, settings: [] },
                relationships: {
                  capability: {
                    data: { id: 'INCREASED_MEMORY_LIMIT', type: 'capabilities' }
                  }
                }
              }
            ]
          }
        }
      }
    })
  })

  it('creates one capability with the Xcode-shaped v1 POST', async () => {
    const { deps, options, sent } = recordingDeps({
      data: { type: 'bundleIdCapabilities', id: 'CAP1' }
    })
    await enableBundleIdCapability(
      deps,
      options,
      team,
      appId,
      'APPLE_ID_AUTH',
      [
        {
          key: 'APPLE_ID_AUTH_APP_CONSENT',
          options: [{ key: 'PRIMARY_APP_CONSENT' }]
        }
      ]
    )
    const request = sent[0] as HttpRequest

    expect(request.method).toBe('POST')
    expect(request.url).toBe(
      'https://developerservices2.apple.com/services/v1/bundleIdCapabilities'
    )
    expect(request.headers).toMatchObject({
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
      'X-Apple-GS-Token': 'gs-token',
      'X-Apple-I-Identity-Id': 'adsid-1',
      'X-Mme-Client-Info': '<client>'
    })
    expect(JSON.parse(String(request.body))).toEqual({
      data: {
        type: 'bundleIdCapabilities',
        attributes: {
          capabilityType: 'APPLE_ID_AUTH',
          settings: [
            {
              key: 'APPLE_ID_AUTH_APP_CONSENT',
              options: [{ key: 'PRIMARY_APP_CONSENT' }]
            }
          ],
          teamId: 'TEAM1'
        },
        relationships: {
          bundleId: { data: { id: 'ABC123', type: 'bundleIds' } },
          capability: {
            data: { id: 'APPLE_ID_AUTH', type: 'capabilities' }
          }
        }
      }
    })
  })

  it('lists capability relationships through the tunneled private GET', async () => {
    const settings = [
      {
        key: 'APPLE_ID_AUTH_APP_CONSENT',
        options: [{ key: 'PRIMARY_APP_CONSENT' }]
      }
    ]
    const { deps, options, sent } = recordingDeps({
      data: [
        {
          type: 'bundleIdCapabilities',
          id: 'CAP1',
          attributes: { capabilityType: 'APPLE_ID_AUTH', settings }
        }
      ]
    })

    const controller = new AbortController()
    await expect(
      listBundleIdCapabilities(
        deps,
        { ...options, signal: controller.signal },
        team,
        appId
      )
    ).resolves.toEqual([
      { id: 'CAP1', capabilityType: 'APPLE_ID_AUTH', settings }
    ])
    const request = sent[0] as HttpRequest
    expect(request.method).toBe('POST')
    expect(request.url).toBe(
      'https://developerservices2.apple.com/services/v1/bundleIds/ABC123/bundleIdCapabilities'
    )
    expect(request.headers?.['X-HTTP-Method-Override']).toBe('GET')
    expect(request.signal).toBeDefined()
    expect(JSON.parse(String(request.body))).toEqual({
      urlEncodedQueryParams: 'teamId=TEAM1'
    })
  })

  it('writes ordinary and debugging memory in one relationship PATCH', async () => {
    const { deps, options, sent } = recordingDeps()
    await enableRelationshipCapabilities(deps, options, team, appId, [
      'INCREASED_MEMORY_LIMIT',
      'INCREASED_MEMORY_LIMIT_DEBUGGING'
    ])

    const body = JSON.parse(String(sent[0]?.body))
    expect(
      body.data.relationships.bundleIdCapabilities.data.map(
        (entry: {
          relationships: {
            capability: { data: { id: string } }
          }
        }) => entry.relationships.capability.data.id
      )
    ).toEqual(['INCREASED_MEMORY_LIMIT', 'INCREASED_MEMORY_LIMIT_DEBUGGING'])
  })

  it('accepts sustained execution as a portal relationship capability', async () => {
    const { deps, options, sent } = recordingDeps()
    await enableRelationshipCapabilities(deps, options, team, appId, [
      'SUSTAINED_EXECUTION'
    ])

    const body = JSON.parse(String(sent[0]?.body))
    expect(
      body.data.relationships.bundleIdCapabilities.data.map(
        (entry: {
          relationships: {
            capability: { data: { id: string } }
          }
        }) => entry.relationships.capability.data.id
      )
    ).toEqual(['SUSTAINED_EXECUTION'])
  })

  it('refuses an empty or unknown relationship capability set before any HTTP write', async () => {
    const { deps, options, sent } = recordingDeps()

    await expect(
      enableRelationshipCapabilities(deps, options, team, appId, [])
    ).rejects.toMatchObject({ code: ErrorCode.Unexpected })
    await expect(
      enableRelationshipCapabilities(deps, options, team, appId, [
        'PUSH_NOTIFICATIONS'
      ])
    ).rejects.toMatchObject({ code: ErrorCode.Unexpected })
    expect(sent).toEqual([])
  })

  it('keeps an existing memory capability when adding debugging memory', async () => {
    const { deps, options, sent } = recordingDeps()
    await enableRelationshipCapabilities(
      deps,
      options,
      team,
      appId,
      ['INCREASED_MEMORY_LIMIT_DEBUGGING'],
      [
        {
          id: 'cap-memory',
          capabilityType: 'INCREASED_MEMORY_LIMIT',
          settings: []
        }
      ]
    )

    const body = JSON.parse(String(sent[0]?.body))
    expect(
      body.data.relationships.bundleIdCapabilities.data.map(
        (entry: {
          relationships: {
            capability: { data: { id: string } }
          }
        }) => entry.relationships.capability.data.id
      )
    ).toEqual(['INCREASED_MEMORY_LIMIT', 'INCREASED_MEMORY_LIMIT_DEBUGGING'])
  })

  it('preserves existing capabilities in the relationship PATCH', async () => {
    const { deps, options, sent } = recordingDeps()
    await enableRelationshipCapabilities(
      deps,
      options,
      team,
      appId,
      ['INCREASED_MEMORY_LIMIT'],
      [
        {
          id: 'CAP1',
          capabilityType: 'APPLE_ID_AUTH',
          settings: [
            {
              key: 'APPLE_ID_AUTH_APP_CONSENT',
              options: [{ key: 'PRIMARY_APP_CONSENT' }]
            }
          ]
        }
      ]
    )

    const body = JSON.parse(String(sent[0]?.body))
    expect(body.data.relationships.bundleIdCapabilities.data).toEqual([
      {
        type: 'bundleIdCapabilities',
        attributes: {
          enabled: true,
          settings: [
            {
              key: 'APPLE_ID_AUTH_APP_CONSENT',
              options: [{ key: 'PRIMARY_APP_CONSENT' }]
            }
          ]
        },
        relationships: {
          capability: {
            data: { id: 'APPLE_ID_AUTH', type: 'capabilities' }
          }
        }
      },
      {
        type: 'bundleIdCapabilities',
        attributes: { enabled: true, settings: [] },
        relationships: {
          capability: {
            data: { id: 'INCREASED_MEMORY_LIMIT', type: 'capabilities' }
          }
        }
      }
    ])
  })

  it('updates one existing capability relationship with team identity', async () => {
    const capabilityState = {
      id: 'CAP1',
      capabilityType: 'APPLE_ID_AUTH',
      settings: []
    }
    const settings = [
      {
        key: 'APPLE_ID_AUTH_APP_CONSENT',
        options: [{ key: 'PRIMARY_APP_CONSENT' }]
      }
    ]
    const { deps, options, sent } = recordingDeps({
      data: { type: 'bundleIdCapabilities', id: 'CAP1' }
    })
    await updateBundleIdCapability(
      deps,
      options,
      team,
      capabilityState,
      settings
    )
    const request = sent[0] as HttpRequest

    expect(request.method).toBe('PATCH')
    expect(request.url).toBe(
      'https://developerservices2.apple.com/services/v1/bundleIdCapabilities/CAP1'
    )
    expect(JSON.parse(String(request.body))).toEqual({
      data: {
        type: 'bundleIdCapabilities',
        id: 'CAP1',
        attributes: {
          capabilityType: 'APPLE_ID_AUTH',
          settings,
          teamId: 'TEAM1'
        }
      }
    })
  })

  it('refuses malformed capability list resources', async () => {
    const { deps, options } = recordingDeps({ data: [{ type: 'other' }] })
    await expect(
      listBundleIdCapabilities(deps, options, team, appId)
    ).rejects.toMatchObject({ code: ErrorCode.AppleProtocolError })
  })

  it('honors the configured v1 endpoint and user agent', async () => {
    const { deps, options, sent } = recordingDeps(undefined, 200, {
      developer: {
        apiBaseUrl: 'https://developer.example/v1/',
        apiUserAgent: 'XcodeTest'
      }
    })
    await enableRelationshipCapabilities(deps, options, team, appId, [
      'INCREASED_MEMORY_LIMIT'
    ])

    expect(sent[0]?.url).toBe('https://developer.example/v1/bundleIds/ABC123')
    expect(sent[0]?.headers?.['User-Agent']).toBe('XcodeTest')
  })

  it('does not start the write after cancellation, but does not abort one already sent', async () => {
    const controller = new AbortController()
    const before = recordingDeps()
    controller.abort()
    await expect(
      enableRelationshipCapabilities(
        before.deps,
        { ...before.options, signal: controller.signal },
        team,
        appId,
        ['INCREASED_MEMORY_LIMIT']
      )
    ).rejects.toThrow()
    expect(before.sent).toHaveLength(0)

    const pending: HttpRequest[] = []
    let running = new AbortController()
    const deps = resolveAppleDeps({
      http: {
        request: async (request) => {
          pending.push(request)
          running.abort()
          return {
            status: 200,
            headers: {},
            body: stream(bytes('{"data":{"type":"bundleIds"}}'))
          }
        }
      },
      webSocket: () => {
        throw new Error('unused')
      },
      secrets: {
        get: async () => undefined,
        set: async () => {},
        delete: async () => {}
      }
    })
    running = new AbortController()
    await enableRelationshipCapabilities(
      deps,
      { ...before.options, signal: running.signal },
      team,
      appId,
      ['INCREASED_MEMORY_LIMIT']
    )

    expect(pending).toHaveLength(1)
    expect(pending[0]?.signal?.aborted).not.toBe(true)
  })

  it('refuses a successful response without a bundle ID resource', async () => {
    const { deps, options } = recordingDeps({ errors: [] })
    await expect(
      enableRelationshipCapabilities(deps, options, team, appId, [
        'INCREASED_MEMORY_LIMIT'
      ])
    ).rejects.toMatchObject({ code: ErrorCode.AppleProtocolError })
  })
})
