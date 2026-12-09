import { describe, expect, it } from 'vitest'

import { urlWithoutSecrets } from '@kernel/urls/public-url.ts'

describe('urlWithoutSecrets', () => {
  it('drops query strings and fragments while keeping the download location', () => {
    expect(
      urlWithoutSecrets(
        'https://example.com/apps/App.ipa?token=secret#fragment'
      )
    ).toBe('https://example.com/apps/App.ipa')
  })
})
