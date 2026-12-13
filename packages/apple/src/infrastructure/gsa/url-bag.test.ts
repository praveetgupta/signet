import { describe, expect, it } from 'vitest'

import { replaceAppleDepsConfig, resolveAppleDeps } from '@apple/deps.ts'
import { urlBag } from '@apple/infrastructure/gsa/url-bag.ts'
import {
  createDict,
  type HttpRequest,
  type HttpResponse,
  serializeXmlPlist
} from '@signet/kernel'

const response = (body: Uint8Array): HttpResponse => ({
  status: 200,
  headers: {},
  body: new ReadableStream({
    start: (controller) => {
      controller.enqueue(body)
      controller.close()
    }
  })
})

const bagResponse = () =>
  response(
    serializeXmlPlist(
      createDict([
        ['urls', createDict([['gsService', 'https://gsa.example.com/service']])]
      ])
    )
  )

describe('URL bag cache', () => {
  it('is reused within a configuration snapshot but not after the configuration is replaced', async () => {
    const requests: HttpRequest[] = []
    const deps = resolveAppleDeps({
      http: {
        request: async (request: HttpRequest) => {
          requests.push(request)
          return bagResponse()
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
      config: {
        retryAttempts: 1,
        urlBagClientInfo: 'old-identity'
      }
    })

    await urlBag(deps)
    await urlBag(deps)
    expect(requests).toHaveLength(1)

    replaceAppleDepsConfig(deps, {
      retryAttempts: 1,
      urlBagClientInfo: 'replacement-identity'
    })
    await urlBag(deps)

    expect(requests).toHaveLength(2)
    expect(requests[1]?.headers?.['X-Mme-Client-Info']).toBe(
      'replacement-identity'
    )
  })
})
