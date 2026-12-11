import { describe, expect, it } from 'vitest'

import {
  isPublicHttpsUrl,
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

  it('accepts ordinary public HTTPS links and refuses obvious local or identity-carrying ones', () => {
    expect(isPublicHttpsUrl('https://example.com/apps/App.ipa?token=1')).toBe(
      true
    )

    for (const url of [
      'http://example.com/App.ipa',
      'https://user:secret@example.com/App.ipa',
      'https://example.com:4443/App.ipa',
      'https://localhost/App.ipa',
      'https://printer.lan/App.ipa',
      'https://nas.local/App.ipa',
      'https://192.168.1.10/App.ipa',
      'https://[fd00::1]/App.ipa',
      'https://intranet/App.ipa',
      'not a url'
    ])
      expect(isPublicHttpsUrl(url)).toBe(false)
  })
})
