import { describe, expect, it } from 'vitest'

import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import { validateRemoteManifest } from '@catalog/domain/manifest-policy.ts'

const remoteManifest = () => structuredClone(DEFAULT_MANIFEST)

describe('validateRemoteManifest', () => {
  it('accepts the built-in manifest inside its own trust boundary', () => {
    expect(validateRemoteManifest(remoteManifest())).toBeDefined()
  })

  it('refuses a remote manifest that changes a license review', () => {
    const remote = remoteManifest()
    const app = remote.apps[0]
    if (!app) throw new Error('missing test app')
    app.license = 'MIT'

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes the license review'
    )
  })

  it('refuses a remote manifest that moves an app to another repository', () => {
    const remote = remoteManifest()
    const app = remote.apps[0]
    if (!app) throw new Error('missing test app')
    const stable = app.channels.stable
    if (stable && 'github' in stable) stable.github.repo = 'evil/example'

    expect(() => validateRemoteManifest(remote)).toThrow('untrusted repository')
  })
  it.each(['changes', 'removes'])(
    'refuses a remote manifest that %s a pinned checksum',
    (change) => {
      const remote = remoteManifest()
      const app = remote.apps.find((candidate) => candidate.id === 'ish')
      const stable = app?.channels.stable
      if (!stable) throw new Error('missing pinned test app')
      if (change === 'changes') stable.sha256 = '0'.repeat(64)
      else delete stable.sha256

      expect(() => validateRemoteManifest(remote)).toThrow(
        'changes the pinned file'
      )
    }
  )

  it('refuses a remote manifest that changes a fixed-tag checksum', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'delta')
    const stable = app?.channels.stable
    if (!stable) throw new Error('missing fixed-tag test app')
    stable.sha256 = '0'.repeat(64)

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes the pinned file'
    )
  })
  it('requires a mirror of a pinned channel to pin the same file', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'ish')
    const stable = app?.channels.stable
    if (!stable || !('github' in stable))
      throw new Error('missing pinned test app')
    stable.mirrors = [
      {
        github: {
          repo: stable.github.repo,
          tag: stable.github.tag,
          asset: stable.github.asset
        }
      }
    ]

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes the pinned file'
    )
  })
})
