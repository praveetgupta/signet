import { describe, expect, it } from 'vitest'

import { DEFAULT_MANIFEST } from '@catalog/domain/default-manifest.ts'
import { validateRemoteManifest } from '@catalog/domain/manifest-policy.ts'

const remoteManifest = () => structuredClone(DEFAULT_MANIFEST)

describe('validateRemoteManifest', () => {
  it('accepts the built-in manifest inside its own trust boundary', () => {
    expect(validateRemoteManifest(remoteManifest())).toBeDefined()
  })

  it('refuses a remote manifest that renames a reviewed app', () => {
    const remote = remoteManifest()
    const app = remote.apps[0]
    if (!app) throw new Error('missing test app')
    app.name = 'Apple Store'

    expect(() => validateRemoteManifest(remote)).toThrow('changes the name')
  })

  it('refuses a remote manifest that adds an unreviewed release channel', () => {
    const remote = remoteManifest()
    const app = remote.apps.find(
      (candidate) => candidate.id === 'livecontainer'
    )
    const stable = app?.channels.stable
    if (!app || !stable) throw new Error('missing channel test app')
    app.channels.nightly = structuredClone(stable)

    expect(() => validateRemoteManifest(remote)).toThrow('changes the channels')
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

  it('refuses a remote manifest that changes the extension-stripping review', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'code')
    if (!app) throw new Error('missing extension test app')
    app.extensionsRequired = false

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes extension stripping review'
    )
  })

  it('refuses a remote manifest that changes the memory capability review', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'reynard')
    if (!app) throw new Error('missing memory test app')
    app.increasedMemoryLimit = false

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes memory capability review'
    )
  })

  it('keeps catalog icons inside upstream repositories already trusted for releases', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'sidestore')
    if (!app) throw new Error('missing icon test app')

    app.iconUrl = `https://raw.githubusercontent.com/SideStore/SideStore/${'0'.repeat(40)}/moved/icon.png`
    expect(validateRemoteManifest(remote)).toBeDefined()

    app.iconUrl =
      'https://raw.githubusercontent.com/SideStore/SideStore/main/moved/icon.png'
    expect(() => validateRemoteManifest(remote)).toThrow(
      'mutable icon reference'
    )

    app.iconUrl =
      'https://github.com/SideStore/SideStore/releases/download/v0.7.0/icon.png'
    expect(validateRemoteManifest(remote)).toBeDefined()

    app.iconUrl =
      'https://github.com/SideStore/SideStore/releases/latest/download/icon.png'
    expect(validateRemoteManifest(remote)).toBeDefined()

    app.iconUrl = 'https://github.com/SideStore/SideStore/raw/main/icon.png'
    expect(() => validateRemoteManifest(remote)).toThrow('untrusted icon host')

    app.iconUrl =
      'https://github.com/SideStore/Other/releases/download/v0.7.0/icon.png'
    expect(() => validateRemoteManifest(remote)).toThrow('untrusted icon host')

    app.iconUrl = 'https://tracking.example.com/icon.png'
    expect(() => validateRemoteManifest(remote)).toThrow('untrusted icon host')
  })

  it('refuses a remote manifest that moves an app to another repository', () => {
    const remote = remoteManifest()
    const app = remote.apps[0]
    if (!app) throw new Error('missing test app')
    const stable = app.channels.stable
    if (stable && 'github' in stable) stable.github.repo = 'evil/example'

    expect(() => validateRemoteManifest(remote)).toThrow('untrusted repository')
  })

  it("rejects Feather's reusable previous repository namespace after the canonical migration", () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'feather')
    const stable = app?.channels.stable
    if (!app || !stable || !('github' in stable))
      throw new Error('missing Feather test app')
    stable.github.repo = 'khcrysalis/Feather'
    app.iconUrl = app.iconUrl?.replace(
      'claration/feather',
      'khcrysalis/Feather'
    )

    expect(() => validateRemoteManifest(remote)).toThrow(/untrusted/)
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

  it('refuses a remote manifest that changes a direct-release checksum', () => {
    const remote = remoteManifest()
    const app = remote.apps.find((candidate) => candidate.id === 'delta')
    const stable = app?.channels.stable
    if (!stable) throw new Error('missing direct test app')
    stable.sha256 = '0'.repeat(64)

    expect(() => validateRemoteManifest(remote)).toThrow(
      'changes the pinned file'
    )
  })

  it.each(['changes', 'removes'])(
    'refuses a remote manifest that %s direct-release version metadata',
    (change) => {
      const remote = remoteManifest()
      const app = remote.apps.find((candidate) => candidate.id === 'retroarch')
      const stable = app?.channels.stable
      if (!stable || !('url' in stable))
        throw new Error('missing direct test app')
      if (change === 'changes') stable.version = '1.22.3'
      else Reflect.deleteProperty(stable, 'version')

      expect(() => validateRemoteManifest(remote)).toThrow(
        'changes the version metadata'
      )
    }
  )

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
