import { describe, expect, it } from 'vitest'

import { readRecords } from '@installer/application/installed/records.ts'
import { createMemoryInstalledStore } from '@installer/infrastructure/memory-installed-store.ts'
import { utf8Decode, utf8Encode } from '@signet/kernel'

describe('installed records', () => {
  it('migrates credentials and signed-link tokens out of remembered URL origins', async () => {
    const installed = createMemoryInstalledStore()
    const record = {
      udid: 'udid',
      bundleId: 'com.example.app.TEAMID',
      originalBundleId: 'com.example.app',
      name: 'App',
      version: '1.0',
      origin: {
        kind: 'url',
        url: 'https://user:secret@example.com/App.ipa?token=secret#fragment'
      },
      installedAt: '2026-12-09T10:00:00.000Z',
      keptKey: 'udid/com.example.app.TEAMID.ipa'
    }
    await installed.set('installed/udid', utf8Encode(JSON.stringify([record])))

    const records = await readRecords({ installed }, 'udid')

    expect(records[0]?.origin).toEqual({
      kind: 'url',
      url: 'https://example.com/App.ipa'
    })
    const saved = utf8Decode(
      (await installed.get('installed/udid')) ?? new Uint8Array()
    )
    expect(saved).toContain('https://example.com/App.ipa')
    expect(saved).not.toContain('user:secret')
    expect(saved).not.toContain('token=secret')
  })
  it('keeps the exact catalog release an install recorded', async () => {
    const installedStore = createMemoryInstalledStore()
    const record = {
      udid: 'udid',
      bundleId: 'org.ppsspp.ppsspp.TEAMID',
      originalBundleId: 'org.ppsspp.ppsspp',
      teamId: 'TEAMID',
      name: 'PPSSPP',
      version: '20000.0.0',
      origin: {
        kind: 'catalog',
        appId: 'ppsspp',
        channel: 'stable',
        releaseVersion: 'v2.0',
        releaseSha256: 'a'.repeat(64)
      },
      installedAt: '2026-12-09T10:00:00.000Z',
      keptKey: 'udid/org.ppsspp.ppsspp.TEAMID.ipa'
    }
    await installedStore.set(
      'installed/udid',
      utf8Encode(JSON.stringify([record]))
    )

    const records = await readRecords({ installed: installedStore }, 'udid')

    expect(records[0]?.teamId).toBe('TEAMID')
    expect(records[0]?.origin).toEqual(record.origin)
  })
})
