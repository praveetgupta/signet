import { describe, expect, it } from 'vitest'

import { encryptAppToken } from '@apple/__tests__/crypto.ts'
import { createAppTokenService } from '@apple/application/app-token.ts'
import type { AnisetteService } from '@apple/application/types.ts'
import { replaceAppleDepsConfig, resolveAppleDeps } from '@apple/deps.ts'
import type { AnisetteData, AppleSession } from '@apple/domain/types.ts'
import {
  createDict,
  type HttpRequest,
  type HttpResponse,
  isPlistDict,
  parsePlist,
  serializeXmlPlist
} from '@signet/kernel'

const CUSTOM_APP = 'com.example.custom.auth'
const GSA_URL = 'https://gsa.example.com/gsService'

const session: AppleSession = {
  appleId: 'someone@example.com',
  adsid: '000123-45-abcd',
  idmsToken: 'test-idms-token',
  sessionKey: new Uint8Array(32).map((_, index) => index + 1),
  cookie: new Uint8Array([4, 5, 6]),
  anisetteServer: 'Example'
}

const anisetteData: AnisetteData = {
  headers: {
    'X-Mme-Device-Id': 'device',
    'X-Apple-I-MD': 'md',
    'X-Apple-I-MD-M': 'mdm'
  },
  identity: { clientInfo: '<client>', userAgent: 'agent' },
  server: 'Example',
  serverAddress: 'https://ani.example'
}

const xmlResponse = (body: Uint8Array): HttpResponse => ({
  status: 200,
  headers: {},
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(body)
      controller.close()
    }
  })
})

const requestedApp = (body: Uint8Array | string | undefined): string => {
  if (!(body instanceof Uint8Array)) throw new Error('missing GSA body')
  const envelope = parsePlist(body)
  const request =
    isPlistDict(envelope) && isPlistDict(envelope.Request)
      ? envelope.Request
      : undefined
  const apps = request?.app
  if (!Array.isArray(apps) || typeof apps[0] !== 'string')
    throw new Error('missing app')

  return apps[0]
}

const setup = () => {
  const requestedApps: string[] = []
  const deps = resolveAppleDeps({
    http: {
      request: async (request: HttpRequest) => {
        if (request.method === 'GET') {
          return xmlResponse(
            serializeXmlPlist(
              createDict([['urls', createDict([['gsService', GSA_URL]])]])
            )
          )
        }
        const app = requestedApp(request.body)
        requestedApps.push(app)
        const tokenPlist = serializeXmlPlist(
          createDict([
            [
              't',
              createDict([
                [
                  app,
                  createDict([
                    ['token', `token-for-${app}`],
                    ['duration', 3600]
                  ])
                ]
              ])
            ]
          ])
        )
        const et = await encryptAppToken(session.sessionKey, tokenPlist)

        return xmlResponse(
          serializeXmlPlist(
            createDict([
              [
                'Response',
                createDict([
                  ['Status', createDict([['ec', 0]])],
                  ['et', et]
                ])
              ]
            ])
          )
        )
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
    clock: { now: () => new Date('2026-12-13T00:00:00Z') },
    config: {
      retryAttempts: 1,
      xcode: { appInfo: CUSTOM_APP }
    }
  })
  const anisette = {
    servers: async () => [{ name: 'Example', address: 'https://ani.example' }],
    get: async () => anisetteData
  } as AnisetteService

  return {
    deps,
    requestedApps,
    service: createAppTokenService(deps, anisette)
  }
}

describe('app token configuration', () => {
  it('uses the configured Xcode app identity when no app is named', async () => {
    const { requestedApps, service } = setup()

    await expect(service.appToken(session)).resolves.toMatchObject({
      app: CUSTOM_APP,
      token: `token-for-${CUSTOM_APP}`
    })
    expect(requestedApps).toEqual([CUSTOM_APP])
  })

  it('uses a replacement configuration for future token requests', async () => {
    const { deps, requestedApps, service } = setup()

    await service.appToken(session)
    replaceAppleDepsConfig(deps, {
      retryAttempts: 1,
      xcode: { appInfo: 'com.example.replacement' }
    })
    await service.appToken(session)

    expect(requestedApps).toEqual([CUSTOM_APP, 'com.example.replacement'])
  })

  it('keeps an explicitly named app ahead of the configured default', async () => {
    const { requestedApps, service } = setup()

    await expect(
      service.appToken(session, 'com.example.explicit')
    ).resolves.toMatchObject({
      app: 'com.example.explicit',
      token: 'token-for-com.example.explicit'
    })
    expect(requestedApps).toEqual(['com.example.explicit'])
  })
})
