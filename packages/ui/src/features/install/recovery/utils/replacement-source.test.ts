import { describe, expect, it } from 'vitest'

import { replacementSource } from '@ui/features/install/recovery/utils/replacement-source.ts'

describe('replacementSource', () => {
  it('keeps identity and replacement choices with the app, not the failed file', () => {
    expect(
      replacementSource('/Users/you/new.ipa', {
        kind: 'url',
        url: 'https://example.com/old.ipa',
        replaces: 'com.example.old',
        customize: {
          displayName: 'Mine',
          bundleId: 'com.example.mine',
          stripExtensions: true
        }
      })
    ).toEqual({
      kind: 'file',
      fileId: '/Users/you/new.ipa',
      replaces: 'com.example.old',
      customize: {
        displayName: 'Mine',
        bundleId: 'com.example.mine',
        stripExtensions: true
      }
    })
  })

  it('uses the refresh facts a kept installed copy cannot carry in its source reference', () => {
    expect(
      replacementSource(
        '/Users/you/new.ipa',
        { kind: 'installed', bundleId: 'com.example.app.TEAMID' },
        {
          replaces: 'com.example.app',
          customize: { bundleId: 'dev.signet.custom' }
        }
      )
    ).toEqual({
      kind: 'file',
      fileId: '/Users/you/new.ipa',
      replaces: 'com.example.app',
      customize: { bundleId: 'dev.signet.custom' }
    })
  })

  it('keeps a required version only when the recovery passes one', () => {
    expect(
      replacementSource(
        '/Users/you/new.ipa',
        { kind: 'url', url: 'https://example.com/old.ipa' },
        { version: '2.0' }
      )
    ).toEqual({
      kind: 'file',
      fileId: '/Users/you/new.ipa',
      version: '2.0'
    })
  })

  it('drops version and checksum state that described the old download', () => {
    expect(
      replacementSource('/Users/you/new.ipa', {
        kind: 'url',
        url: 'https://example.com/old.ipa',
        sha256: 'a'.repeat(64),
        version: '1.0'
      })
    ).toEqual({ kind: 'file', fileId: '/Users/you/new.ipa' })
  })
})
