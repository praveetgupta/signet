import { describe, expect, it } from 'vitest'

import { isAllowedExternalLink } from '@desktop/main/external-links.ts'

describe('isAllowedExternalLink', () => {
  it('allows Signet support/trust pages and Apple’s account and developer pages', () => {
    expect(
      isAllowedExternalLink(
        'https://github.com/praveetgupta/signet/issues/new?title=x&body=y'
      )
    ).toBe(true)
    for (const path of [
      '/praveetgupta/signet/tree/main',
      '/praveetgupta/signet/blob/main/LICENSE',
      '/praveetgupta/signet/blob/main/NOTICE',
      '/praveetgupta/signet/blob/main/docs/privacy.md',
      '/praveetgupta/signet/blob/main/docs/security-review.md',
      '/praveetgupta/signet/blob/main/docs/validation.md',
      '/praveetgupta/signet/blob/main/docs/code-signing-policy.md'
    ])
      expect(isAllowedExternalLink(`https://github.com${path}`), path).toBe(
        true
      )
    expect(isAllowedExternalLink('https://account.apple.com')).toBe(true)
    expect(isAllowedExternalLink('https://developer.apple.com/account')).toBe(
      true
    )
  })

  it('refuses everything else', () => {
    for (const url of [
      // eslint-disable-next-line sonarjs/no-clear-text-protocols -- plain HTTP must be refused
      'http://github.com/praveetgupta/signet/issues/new',
      'https://github.com/praveetgupta/signet/settings',
      'https://github.com/praveetgupta/signet/issues/newer',
      'https://github.com.evil.example/praveetgupta/signet/issues/new',
      'https://user:pass@account.apple.com',
      'https://developer.apple.com/download',
      'file:///etc/passwd',
      'not a url'
    ])
      expect(isAllowedExternalLink(url), url).toBe(false)
  })

  it("allows macOS's Local Network settings, by its exact URL only", () => {
    expect(
      isAllowedExternalLink(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork'
      )
    ).toBe(true)
    expect(
      isAllowedExternalLink(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera'
      )
    ).toBe(false)
  })
})
