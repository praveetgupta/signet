import * as pkijs from 'pkijs'
import { describe, expect, it } from 'vitest'

import { resolveAppleDeps } from '@apple/deps.ts'
import type { AnisetteData, AppleConfigOverrides } from '@apple/domain/types.ts'
import {
  developerRequest,
  developerUrl
} from '@apple/infrastructure/developer/client.ts'
import { createCertificateRequest } from '@apple/infrastructure/developer/csr.ts'
import {
  toAppIds,
  toCertificates,
  toTeams
} from '@apple/infrastructure/developer/parse.ts'
import {
  createDict,
  ErrorCode,
  fromBase64,
  type HttpRequest,
  isPlistDict,
  type PlistDict,
  parsePlist,
  serializeXmlPlist
} from '@signet/kernel'

const anisette: AnisetteData = {
  headers: {
    'X-Mme-Device-Id': 'dev',
    'X-Apple-I-MD': 'md',
    'X-Apple-I-MD-M': 'mdm',
    'X-Apple-I-TimeZone': 'UTC'
  },
  identity: { clientInfo: '<client>', userAgent: 'agent' },
  server: 'test',
  serverAddress: 'https://ani.test'
}

/** A fake HttpClient answering every request with `answer` and recording what was sent. */
const recordingDeps = (
  answer: PlistDict,
  status = 200,
  config: AppleConfigOverrides = {}
) => {
  const sent: HttpRequest[] = []
  const deps = resolveAppleDeps({
    http: {
      request: async (request) => {
        sent.push(request)
        const body = serializeXmlPlist(answer)

        return {
          status,
          headers: {},
          body: new ReadableStream({
            start: (controller) => {
              controller.enqueue(body)
              controller.close()
            }
          })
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
    },
    config
  })
  const options = {
    anisette: async () => anisette,
    auth: async () => ({ token: 'gs-token', adsid: 'adsid-1' })
  }

  return { deps, options, sent }
}

describe('developer client', () => {
  it('builds the URL per platform', () => {
    const { deps } = recordingDeps(createDict())
    expect(developerUrl(deps, 'listTeams', 'any')).toBe(
      'https://developerservices2.apple.com/services/QH65B2/listTeams.action?clientId=XABBG36SBA'
    )
    expect(developerUrl(deps, 'listAppIds', 'ios')).toContain(
      '/QH65B2/ios/listAppIds.action'
    )
    expect(developerUrl(deps, 'addDevice', 'tvos')).toContain(
      '/QH65B2/tvos/addDevice.action'
    )
  })

  it('uses the configured developer endpoint identity', async () => {
    const { deps, options, sent } = recordingDeps(
      createDict([['resultCode', 0]]),
      200,
      {
        developer: {
          baseUrl: 'https://developer.example/services/TEST/',
          clientId: 'CLIENT1',
          protocolVersion: 'TEST'
        }
      }
    )

    await developerRequest(deps, options, 'listDevices', 'ios')

    expect(sent[0]?.url).toBe(
      'https://developer.example/services/TEST/ios/listDevices.action?clientId=CLIENT1'
    )
    const body = parsePlist(sent[0]?.body as Uint8Array)
    expect(isPlistDict(body) && body.clientId).toBe('CLIENT1')
    expect(isPlistDict(body) && body.protocolVersion).toBe('TEST')
  })

  it('sends the envelope, token, adsid and only the cpd anisette headers', async () => {
    const { deps, options, sent } = recordingDeps(
      createDict([['resultCode', 0]])
    )
    await developerRequest(deps, options, 'listDevices', 'ios', [
      ['teamId', 'TEAM1']
    ])
    const request = sent[0] as HttpRequest
    expect(request.headers?.['X-Apple-GS-Token']).toBe('gs-token')
    expect(request.headers?.['X-Apple-I-Identity-Id']).toBe('adsid-1')
    expect(request.headers?.['X-Apple-I-MD']).toBe('md')
    expect(request.headers?.['X-Apple-I-TimeZone']).toBeUndefined()
    const body = parsePlist(request.body as Uint8Array)
    expect(isPlistDict(body) && body.clientId).toBe('XABBG36SBA')
    expect(isPlistDict(body) && body.teamId).toBe('TEAM1')
    expect(isPlistDict(body) && String(body.requestId)).toMatch(
      /^[0-9A-F-]{36}$/
    )
  })

  it('cancels reads but lets a started write finish within its ordinary timeout', async () => {
    const sent: HttpRequest[] = []
    let finish: (() => void) | undefined
    const deps = resolveAppleDeps({
      http: {
        request: async (request) => {
          sent.push(request)
          await new Promise<void>((resolve, reject) => {
            finish = resolve
            request.signal?.addEventListener(
              'abort',
              () => reject(request.signal?.reason),
              { once: true }
            )
          })
          const body = serializeXmlPlist(createDict([['resultCode', 0]]))

          return {
            status: 200,
            headers: {},
            body: new ReadableStream({
              start: (controller) => {
                controller.enqueue(body)
                controller.close()
              }
            })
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
    const controller = new AbortController()
    const options = {
      anisette: async () => anisette,
      auth: async () => ({ token: 'gs-token', adsid: 'adsid-1' }),
      signal: controller.signal
    }
    const write = developerRequest(deps, options, 'submitDevelopmentCSR', 'ios')
    let settled = false
    void write.then(
      () => {
        settled = true
      },
      () => {
        settled = true
      }
    )
    for (let index = 0; index < 10 && sent.length < 1; index++)
      await Promise.resolve()
    expect(sent).toHaveLength(1)
    controller.abort()
    await Promise.resolve()
    expect(settled).toBe(false)
    finish?.()
    await expect(write).resolves.toBeDefined()
    expect(sent).toHaveLength(1)

    const readController = new AbortController()
    const reason = new DOMException('cancelled', 'AbortError')
    const read = developerRequest(
      deps,
      { ...options, signal: readController.signal },
      'listTeams',
      'any'
    )
    for (let index = 0; index < 10 && sent.length < 2; index++)
      await Promise.resolve()
    expect(sent).toHaveLength(2)
    readController.abort(reason)
    await expect(read).rejects.toBe(reason)
    expect(sent[1]?.signal?.aborted).toBe(true)
  })

  it('turns resultCode into catalogued errors and 401/403 into session/eligibility errors', async () => {
    const limit = recordingDeps(
      createDict([
        ['resultCode', 7460],
        ['userString', 'too many certificates']
      ])
    )
    await expect(
      developerRequest(limit.deps, limit.options, 'submitDevelopmentCSR', 'ios')
    ).rejects.toMatchObject({
      code: ErrorCode.CertificateLimit
    })
    const expired = recordingDeps(createDict(), 401)
    await expect(
      developerRequest(expired.deps, expired.options, 'listAppIds', 'ios')
    ).rejects.toMatchObject({
      code: ErrorCode.SessionExpired
    })
    const refused = recordingDeps(createDict(), 403)
    await expect(
      developerRequest(refused.deps, refused.options, 'listTeams', 'any')
    ).rejects.toMatchObject({
      code: ErrorCode.NotEligibleForDevelopment
    })
  })
})

describe('response parsing', () => {
  const skip = () => {}

  it('clamps a negative App ID quantity to zero, saying a negative one is unreliable', () => {
    expect(
      toAppIds(
        createDict([
          ['appIds', []],
          ['availableQuantity', -1],
          ['maxQuantity', 10]
        ]),
        skip
      ).quota
    ).toEqual({
      max: 10,
      available: 0,
      isUnreliable: true
    })
  })

  it('treats a missing App ID quantity, which a paid team has, as no limit', () => {
    expect(toAppIds(createDict([['appIds', []]]), skip).quota).toEqual({
      available: 0,
      isUnlimited: true
    })
  })

  it('skips malformed entries instead of failing the list', () => {
    const skipped: unknown[] = []
    const certificates = toCertificates(
      createDict([
        [
          'certificates',
          [
            createDict([
              ['serialNumber', 'AB12'],
              ['machineName', 'Signet'],
              ['certificatePlatform', 'ios']
            ]),
            createDict([['name', 'no serial']])
          ]
        ]
      ]),
      (entry) => skipped.push(entry)
    )
    expect(certificates.map((certificate) => certificate.machineName)).toEqual([
      'Signet'
    ])
    expect(skipped).toHaveLength(1)
  })

  it('detects free (personal) teams', () => {
    const teams = toTeams(
      createDict([
        [
          'teams',
          [
            createDict([
              ['teamId', 'FREE1'],
              ['name', 'Dan'],
              [
                'memberships',
                [createDict([['name', 'Xcode Free Provisioning Program']])]
              ]
            ]),
            createDict([
              ['teamId', 'PAID1'],
              ['name', 'Company'],
              [
                'memberships',
                [createDict([['name', 'Apple Developer Program']])]
              ]
            ])
          ]
        ]
      ]),
      skip
    )
    expect(teams.map((team) => [team.id, team.isFree])).toEqual([
      ['FREE1', true],
      ['PAID1', false]
    ])
  })
})

describe('certificate signing request', () => {
  it('is a valid, self-signed PKCS#10 request with the machine name as CN', async () => {
    const { csrPem, privateKey } = await createCertificateRequest('Signet')
    expect(csrPem).toMatch(/^-----BEGIN CERTIFICATE REQUEST-----\n/)
    const der = fromBase64(csrPem.replace(/-----[A-Z ]+-----|\s+/g, ''))
    const request = pkijs.CertificationRequest.fromBER(der.slice().buffer)
    expect(await request.verify()).toBe(true)
    const cn = request.subject.typesAndValues.find(
      (entry) => entry.type === '2.5.4.3'
    )
    expect(cn?.value.valueBlock.value).toBe('Signet')
    expect(privateKey.byteLength).toBeGreaterThan(1000)
  })
})
