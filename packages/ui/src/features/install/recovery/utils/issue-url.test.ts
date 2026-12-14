import { describe, expect, it } from 'vitest'

import { issueUrl } from '@ui/features/install/recovery/utils/issue-url.ts'

const facts = {
  appVersion: '0.0.0-test',
  code: 'device.locked',
  step: 'Install on the device (install-0)',
  install: 'SideStore, Stable (sidestore, stable)',
  device: 'iPhone 16 Pro (iPhone17,1), iOS 26.1'
}

describe('issueUrl', () => {
  it('opens the structured bug form with safe facts and diagnostics filled in', () => {
    const url = new URL(
      issueUrl({
        facts,
        platform: 'Linux',
        diagnostics: 'Signet diagnostics\ncode: device.locked'
      })
    )

    expect(url.origin + url.pathname).toBe(
      'https://github.com/praveetgupta/signet/issues/new'
    )
    expect(url.searchParams.get('template')).toBe('bug.yml')
    expect(url.searchParams.get('title')).toBe('Install failed: device.locked')
    expect(url.searchParams.get('what')).toBe(
      'Signet failed with error code `device.locked`.'
    )
    expect(url.searchParams.get('version')).toBe('0.0.0-test')
    expect(url.searchParams.get('platform')).toBe('Linux')
    expect(url.searchParams.get('device')).toBe(
      'iPhone 16 Pro (iPhone17,1), iOS 26.1'
    )
    expect(url.searchParams.get('logs')).toBe(
      'Signet diagnostics\ncode: device.locked'
    )
    expect(url.searchParams.get('body')).toBeNull()
  })

  it('bounds very large batch diagnostics so GitHub does not reject the URL', () => {
    const diagnostics = `Signet diagnostics\n${'long-app-name 1.0 (file), '.repeat(200)}`
    const url = new URL(issueUrl({ facts, platform: 'Linux', diagnostics }))
    const logs = url.searchParams.get('logs') ?? ''

    expect(diagnostics.length).toBeGreaterThan(2_000)
    expect(logs.length).toBeLessThanOrEqual(2_000)
    expect(logs).toContain(
      'truncated; use Copy diagnostics in Signet for the complete text.'
    )
  })

  it('leaves an unknown device for the reporter instead of filling noise', () => {
    const url = new URL(
      issueUrl({
        facts: { ...facts, device: 'unknown' },
        platform: 'Windows',
        diagnostics: 'Signet diagnostics'
      })
    )

    expect(url.searchParams.get('device')).toBeNull()
  })
})
