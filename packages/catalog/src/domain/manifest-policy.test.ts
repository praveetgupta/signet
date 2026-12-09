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
})
