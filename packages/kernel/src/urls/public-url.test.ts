import { describe, expect, it } from 'vitest'

import {
  urlWithoutCredentials,
  urlWithoutSecrets
} from '@kernel/urls/public-url.ts'

describe('public URLs', () => {
  it('drops query strings and fragments while keeping the download location', () => {
    expect(
      urlWithoutSecrets(
        'https://example.com/apps/App.ipa?token=secret#fragment'
      )
    ).toBe('https://example.com/apps/App.ipa')
  })

  it('drops embedded credentials too', () => {
    expect(
      urlWithoutSecrets(
        'https://user:secret@example.com/apps/App.ipa?token=secret'
      )
    ).toBe('https://example.com/apps/App.ipa')
    expect(
      urlWithoutCredentials('https://user:secret@example.com/apps.json?keep=1')
    ).toBe('https://example.com/apps.json?keep=1')
  })
})
