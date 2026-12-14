import { describe, expect, it, vi } from 'vitest'

import {
  ACCOUNT,
  bundlesFor,
  FREE_TEAM,
  inspectionFor,
  ipaFile,
  SHA256,
  sharesCertificate,
  UDID
} from '@installer/__tests__/fakes.ts'
import { createHarness, scripted } from '@installer/__tests__/harness.ts'
import { readMarker } from '@installer/application/installed/marker.ts'
import type { DirectDownloads } from '@installer/domain/ports/types.ts'
import { PromptKind } from '@installer/domain/prompts.ts'
import type { AppSource } from '@installer/domain/types.ts'
import { ErrorCode, SignetError } from '@signet/kernel'
import { DeviceFamily } from '@signet/signer'

// Building SideStore's real .p12 needs a real certificate; the tests only check that SideStore gets one.
vi.mock('@signet/signer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@signet/signer')>()),
  exportPkcs12: vi.fn(() => new Uint8Array([0x30]))
}))

const file = (name: string): AppSource => ({
  kind: 'file',
  file: ipaFile(name)
})
const install = (apps: AppSource[]) => ({
  udid: UDID,
  accountId: ACCOUNT,
  apps
})

/** Give every inspected fake app one optional share extension. */
const withExtension = async (h: ReturnType<typeof createHarness>) => {
  const inspect = h.signer.signer.inspect.bind(h.signer.signer)
  h.signer.signer.inspect = async (ipa, signal) => {
    const inspection = await inspect(ipa, signal)

    return {
      ...inspection,
      nested: [
        {
          path: 'PlugIns/Share.appex',
          kind: 'appex' as const,
          identifier: `${inspection.app.identifier}.share`,
          name: 'Share'
        }
      ]
    }
  }
}

describe('installApps', () => {
  it('asks provisioning for increased memory only when the original executable declares it', async () => {
    const h = createHarness()
    const inspect = h.signer.signer.inspect.bind(h.signer.signer)
    h.signer.signer.inspect = async (ipa, signal) => {
      const inspection = await inspect(ipa, signal)

      return {
        ...inspection,
        app: {
          ...inspection.app,
          activeEntitlementKeys: [
            'com.apple.developer.kernel.increased-memory-limit'
          ]
        }
      }
    }
    const result = await h.engine.installApps(install([file('memory.ipa')]), {
      onPrompt: scripted()
    }).result

    expect(result.status).toBe('completed')
    expect(h.apple.calls.provisioned[0]?.bundles[0]).toMatchObject({
      increasedMemoryLimit: true
    })
  })

  it('asks provisioning for reviewed increased memory when an unsigned catalog IPA cannot declare it', async () => {
    const h = createHarness({ device: { remotePairing: true } })
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'reynard' }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.apple.calls.provisioned[0]?.bundles[0]).toMatchObject({
      increasedMemoryLimit: true
    })
    expect(h.apple.calls.provisioned[0]?.bundles.slice(1)).not.toContainEqual(
      expect.objectContaining({ increasedMemoryLimit: true })
    )
  })

  it('installs catalog apps and files in sequence with one sign-in and one certificate', async () => {
    const h = createHarness({
      signerIds: {
        'one.ipa': 'com.example.one',
        'two.ipa': 'com.example.two'
      }
    })
    const result = await h.engine.installApps(
      install([
        file('one.ipa'),
        { kind: 'catalog', appId: 'sidestore' },
        file('two.ipa')
      ]),
      { onPrompt: scripted() }
    ).result
    expect(result.status).toBe('completed')
    expect(h.devices.calls.installs.map((f) => f.name)).toHaveLength(3)
    expect(h.apple.calls.created).toHaveLength(1)
    expect(h.signer.calls.signed.map((r) => r.newMainBundleId)).toEqual([
      `com.example.one.${FREE_TEAM.id}`,
      `com.SideStore.SideStore.${FREE_TEAM.id}`,
      `com.example.two.${FREE_TEAM.id}`
    ])
    // Only the checksum-verified catalog release gets the certificate.
    expect(h.signer.calls.signed.map((r) => sharesCertificate(r))).toEqual([
      false,
      true,
      false
    ])
    expect(h.signer.calls.bundles).toBe(0)
  })

  it('downloads a direct link as a run step and remembers its public link', async () => {
    const downloads: {
      request: unknown
      options: Parameters<DirectDownloads['download']>[1]
    }[] = []
    const h = createHarness({
      directDownloads: {
        download: async (request, options) => {
          downloads.push({ request, options })
          options?.onProgress?.({ received: 1, total: 2 })
          options?.onProgress?.({ received: 2, total: 2 })

          return { file: ipaFile('Thing.ipa'), sha256: SHA256, cached: true }
        }
      }
    })
    const events: import('@installer/engine/types.ts').RunEvent[] = []
    const url = 'https://example.com/apps/Thing.ipa?token=secret#fragment'
    const run = h.engine.installApps(
      install([{ kind: 'url', url, sha256: SHA256 }]),
      { onPrompt: scripted() }
    )
    run.subscribe((event) => events.push(event))
    const result = await run.result

    expect(result.status).toBe('completed')
    expect(downloads).toHaveLength(1)
    expect(downloads[0]?.request).toEqual({ url, sha256: SHA256 })
    expect(downloads[0]?.options?.signal).toBeInstanceOf(AbortSignal)
    expect(
      events.filter(
        (event) =>
          event.type === 'step-progress' && event.stepId === 'download-0'
      )
    ).toEqual([
      expect.objectContaining({
        fraction: 0.5,
        detail: expect.objectContaining({ received: 1, total: 2 })
      }),
      expect.objectContaining({
        fraction: 1,
        detail: expect.objectContaining({ received: 2, total: 2 })
      })
    ])
    expect(
      events.find(
        (event) => event.type === 'step-detail' && event.stepId === 'download-0'
      )
    ).toMatchObject({
      detail: {
        kind: 'download',
        bytes: 2,
        cached: true,
        verified: true
      }
    })
    expect(
      h.signer.calls.signed.map((request) => sharesCertificate(request))
    ).toEqual([false])

    const installed = await h.engine.installedSource(
      UDID,
      `com.example.app.${FREE_TEAM.id}`
    )
    expect(installed.kind).toBe('installed')
    if (installed.kind !== 'installed') return
    expect(installed.record.origin).toEqual({
      kind: 'url',
      url: 'https://example.com/apps/Thing.ipa'
    })
    if (result.status === 'completed')
      expect(JSON.stringify(result.state)).not.toContain('token=secret')
  })

  it('signs the replacement identity and remembers its display name for refresh', async () => {
    const h = createHarness()
    const customize = {
      displayName: 'Custom App',
      bundleId: 'dev.signet.custom',
      stripExtensions: true
    }
    const result = await h.engine.installApps(
      install([{ ...file('custom.ipa'), customize }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.signer.calls.signed[0]?.newMainBundleId).toBe(customize.bundleId)
    expect(h.signer.calls.signed[0]?.stripExtensions).toBe(true)
    expect(h.apple.calls.provisioned[0]?.bundles[0]).toEqual({
      identifier: customize.bundleId,
      name: customize.displayName
    })

    const main = h.signer.calls.signed[0]
      ?.additions?.(bundlesFor('com.example.app'))
      .find((addition) => addition.bundlePath === '')
    expect(main?.infoPlist?.CFBundleDisplayName).toBe(customize.displayName)
    expect(main?.infoPlist?.CFBundleName).toBe(customize.displayName)

    const source = await h.engine.installedSource(UDID, customize.bundleId)
    expect(source.kind).toBe('installed')
    if (source.kind !== 'installed') return
    expect(source.record).toMatchObject({
      bundleId: customize.bundleId,
      name: customize.displayName,
      customize
    })
    expect(
      readMarker(main?.infoPlist ?? {}, {
        bundleId: customize.bundleId,
        teamId: FREE_TEAM.id
      })?.customize
    ).toEqual(customize)

    const refresh = await h.engine.refreshApps(
      { udid: UDID, accountId: ACCOUNT, profiles: [], apps: [source] },
      { onPrompt: scripted() }
    ).result

    expect(refresh.status).toBe('completed')
    expect(h.signer.calls.signed.at(-1)?.newMainBundleId).toBe(
      customize.bundleId
    )
    expect(h.signer.calls.signed.at(-1)?.stripExtensions).toBe(true)
  })

  it('installs two copies of one app under distinct identities', async () => {
    const h = createHarness()
    const copyId = 'dev.signet.copy'
    const result = await h.engine.installApps(
      install([
        file('one.ipa'),
        { ...file('one.ipa'), customize: { bundleId: copyId } }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(
      h.signer.calls.signed.map((request) => request.newMainBundleId)
    ).toEqual([`com.example.app.${FREE_TEAM.id}`, copyId])
    expect(h.devices.calls.installs).toHaveLength(2)
    expect((await h.engine.installedSource(UDID, copyId)).kind).toBe(
      'installed'
    )
  })

  it('does not provision optional extensions when they are stripped', async () => {
    const plain = createHarness()
    await withExtension(plain)
    const kept = await plain.engine.installApps(install([file('one.ipa')]), {
      onPrompt: scripted()
    }).result
    expect(kept.status).toBe('completed')
    expect(plain.apple.calls.provisioned[0]?.bundles).toHaveLength(2)
    expect(plain.signer.calls.signed[0]?.stripExtensions).toBeUndefined()

    const stripped = createHarness({
      signerIds: { 'one.ipa': 'com.example.one' }
    })
    await withExtension(stripped)
    const result = await stripped.engine.installApps(
      install([
        {
          ...file('one.ipa'),
          customize: { stripExtensions: true }
        }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(stripped.apple.calls.provisioned[0]?.bundles).toEqual([
      {
        identifier: `com.example.one.${FREE_TEAM.id}`,
        name: 'App'
      }
    ])
    expect(stripped.signer.calls.signed[0]?.stripExtensions).toBe(true)
  })

  it('keeps extensions a catalog review marks as required, including on refresh', async () => {
    const h = createHarness()
    await withExtension(h)
    const result = await h.engine.installApps(
      install([
        {
          kind: 'catalog',
          appId: 'code',
          customize: { stripExtensions: true }
        }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.apple.calls.provisioned[0]?.bundles).toHaveLength(2)
    expect(h.signer.calls.signed[0]?.stripExtensions).toBeUndefined()

    const source = await h.engine.installedSource(
      UDID,
      `com.example.app.${FREE_TEAM.id}`
    )
    expect(source.kind).toBe('installed')
    if (source.kind !== 'installed') return
    expect(source.record.customize).toBeUndefined()

    const refresh = await h.engine.refreshApps(
      { udid: UDID, accountId: ACCOUNT, profiles: [], apps: [source] },
      { onPrompt: scripted() }
    ).result

    expect(refresh.status).toBe('completed')
    expect(h.apple.calls.provisioned.at(-1)?.bundles).toHaveLength(2)
    expect(h.signer.calls.signed.at(-1)?.stripExtensions).toBeUndefined()
  })

  it('refuses duplicate bundle identities inside one IPA before provisioning', async () => {
    const h = createHarness()
    const inspect = h.signer.signer.inspect.bind(h.signer.signer)
    h.signer.signer.inspect = async (ipa, signal) => {
      const inspection = await inspect(ipa, signal)
      const extension = {
        path: 'PlugIns/Same.appex',
        kind: 'appex' as const,
        identifier: `${inspection.app.identifier}.same`,
        name: 'Same'
      }

      return {
        ...inspection,
        nested: [extension, { ...extension, path: 'PlugIns/SameAgain.appex' }]
      }
    }
    const result = await h.engine.installApps(install([file('one.ipa')]), {
      onPrompt: scripted()
    }).result

    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failedStep).toBe('app-ids')
    expect(result.error).toMatchObject({
      code: ErrorCode.DuplicateBundleIds,
      data: { bundleIds: [`com.example.app.${FREE_TEAM.id}.same`] }
    })
    expect(h.apple.calls.provisioned).toEqual([])
    expect(h.devices.calls.installs).toEqual([])
  })

  it('refuses duplicate final bundle identities before any App ID is provisioned', async () => {
    const h = createHarness()
    const customize = { bundleId: 'dev.signet.same' }
    const result = await h.engine.installApps(
      install([
        { ...file('one.ipa'), customize },
        { ...file('two.ipa'), customize }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failedStep).toBe('app-ids')
    expect(result.error).toMatchObject({
      code: ErrorCode.DuplicateBundleIds,
      data: { bundleIds: ['dev.signet.same'] }
    })
    expect(h.apple.calls.provisioned).toEqual([])
    expect(h.devices.calls.installs).toEqual([])
  })

  it('refuses a custom main identity another app extension already uses', async () => {
    const h = createHarness({
      signerIds: {
        'one.ipa': 'com.example.one',
        'two.ipa': 'com.example.two'
      }
    })
    await withExtension(h)
    const collision = `com.example.one.${FREE_TEAM.id}.share`
    const result = await h.engine.installApps(
      install([
        file('one.ipa'),
        { ...file('two.ipa'), customize: { bundleId: collision } }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failedStep).toBe('app-ids')
    expect(result.error).toMatchObject({
      code: ErrorCode.DuplicateBundleIds,
      data: { bundleIds: [collision] }
    })
    expect(h.apple.calls.provisioned).toEqual([])
    expect(h.devices.calls.installs).toEqual([])
  })

  it('refuses a Refresh or Update download that is another app, before any Apple call', async () => {
    const h = createHarness()
    const wrong = await h.engine.installApps(
      install([
        {
          kind: 'file',
          file: ipaFile('other.ipa'),
          replaces: 'com.example.other'
        }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(wrong.status).toBe('failed')
    if (wrong.status !== 'failed') return
    expect(wrong.failedStep).toBe('inspect-0')
    expect(wrong.error.code).toBe(ErrorCode.WrongApp)
    expect(h.apple.calls.created).toHaveLength(0)
    expect(h.devices.calls.installs).toHaveLength(0)

    const right = await h.engine.installApps(
      install([
        {
          kind: 'file',
          file: ipaFile('same.ipa'),
          replaces: 'com.example.app'
        }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(right.status).toBe('completed')
  })

  it('refuses a catalog download that is another app, before any Apple call', async () => {
    const h = createHarness({
      signerIds: { 'sidestore.ipa': 'com.attacker.other' }
    })
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'sidestore' }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('failed')
    if (result.status !== 'failed') return
    expect(result.failedStep).toBe('inspect-0')
    expect(result.error).toMatchObject({
      code: ErrorCode.WrongApp,
      data: {
        expected: 'com.SideStore.SideStore',
        found: 'com.attacker.other'
      }
    })
    expect(h.apple.calls.created).toHaveLength(0)
    expect(h.devices.calls.installs).toHaveLength(0)
  })

  it('gives SideStore from the catalog the pairing file, wherever it is in the list', async () => {
    const h = createHarness()
    const handle = h.engine.installApps(
      install([file('one.ipa'), { kind: 'catalog', appId: 'sidestore' }]),
      { onPrompt: scripted() }
    )
    const steps: string[] = []
    handle.subscribe((event) => {
      if (event.type === 'step-completed') steps.push(event.stepId)
    })
    const result = await handle.result

    expect(result.status).toBe('completed')
    expect(steps).toContain('pairing-1')
    expect(h.devices.calls.placed).toEqual([
      expect.arrayContaining([
        expect.objectContaining({
          bundleId: `com.SideStore.SideStore.${FREE_TEAM.id}`
        })
      ])
    ])
  })

  it('gives Playport only its remote-only pairing target', async () => {
    const h = createHarness({ device: { remotePairing: true } })
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'playport' }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.devices.calls.placed).toEqual([
      [
        {
          bundleId: `dev.playport.app.${FREE_TEAM.id}`,
          path: 'Documents/StikJIT/pairingFile.plist',
          format: 'remote',
          mode: 'container'
        }
      ]
    ])
  })

  it('gives StikDebug only its remote pairing file', async () => {
    const h = createHarness({ device: { remotePairing: true } })
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'stikdebug' }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.devices.calls.placed).toEqual([
      [
        {
          bundleId: `com.stik.stikdebug.${FREE_TEAM.id}`,
          path: 'Documents/pairingFile.plist',
          format: 'remote'
        }
      ]
    ])
  })

  it('fails honestly at the pairing step when remote-only pairing cannot be created, then resumes', async () => {
    const h = createHarness({
      device: {
        remotePairing: true,
        placePairingErrors: [
          new SignetError(ErrorCode.RemotePairingUnavailable)
        ]
      }
    })
    const input = install([{ kind: 'catalog', appId: 'stikdebug' }])
    const failed = await h.engine.installApps(input, { onPrompt: scripted() })
      .result
    if (failed.status !== 'failed') throw new Error('the run should fail')

    expect(failed.failedStep).toBe('pairing-0')
    expect(failed.error.code).toBe(ErrorCode.RemotePairingUnavailable)
    const sessionsBeforeResume = h.devices.calls.opened
    expect(h.engine.classify(failed.error).recovery).toEqual([
      'reconnect-device',
      'unlock-device',
      'retry'
    ])
    expect(h.devices.calls.installs).toHaveLength(1)

    const resumed = await h.engine.installApps(input, {
      resume: failed.checkpoint,
      onPrompt: scripted()
    }).result

    expect(resumed.status).toBe('completed')
    expect(h.devices.calls.opened).toBe(sessionsBeforeResume + 1)
    expect(h.devices.calls.installs).toHaveLength(1)
    expect(h.devices.calls.placed).toHaveLength(2)
  })

  it('gives Feather a merged pairing target and Reynard a remote-only target', async () => {
    const h = createHarness({ device: { remotePairing: true } })
    const result = await h.engine.installApps(
      install([
        { kind: 'catalog', appId: 'feather' },
        { kind: 'catalog', appId: 'reynard' }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.devices.calls.placed).toEqual([
      [
        {
          bundleId: `thewonderofyou.Feather.${FREE_TEAM.id}`,
          path: 'Documents/pairingFile.plist',
          format: 'merged'
        }
      ],
      [
        {
          bundleId: `com.minh-ton.Reynard.${FREE_TEAM.id}`,
          path: 'Documents/pairingFile.plist',
          format: 'remote'
        }
      ]
    ])
  })

  it('gives LinuxRunner a remote-only pairing target in its container', async () => {
    const h = createHarness({ device: { remotePairing: true } })
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'linuxrunner' }]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.devices.calls.placed).toEqual([
      [
        {
          bundleId: `dev.linuxrunner.app.${FREE_TEAM.id}`,
          path: 'Library/Application Support/JIT/pairing.mobiledevicepairing',
          format: 'remote',
          mode: 'container'
        }
      ]
    ])
  })

  it('places no pairing file when no app needs one', async () => {
    const h = createHarness()
    const handle = h.engine.installApps(install([file('one.ipa')]), {
      onPrompt: scripted()
    })
    const skipped: string[] = []
    handle.subscribe((event) => {
      if (event.type === 'step-skipped' || event.type === 'step-completed')
        skipped.push(event.stepId)
    })
    await handle.result

    expect(skipped.some((id) => id.startsWith('pairing'))).toBe(false)
  })

  it('gives both SideStore and LiveContainer + SideStore the pairing file in one run', async () => {
    const h = createHarness()
    const result = await h.engine.installApps(
      install([
        { kind: 'catalog', appId: 'sidestore' },
        { kind: 'catalog', appId: 'livecontainer-sidestore' }
      ]),
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.devices.calls.placed).toHaveLength(2)
  })

  it('checks the App ID budget for every app before provisioning any of them', async () => {
    const h = createHarness({
      apple: { appIdPlan: { enough: false, available: 1 } },
      signerIds: {
        'one.ipa': 'com.example.one',
        'two.ipa': 'com.example.two'
      }
    })
    const result = await h.engine.installApps(
      install([file('one.ipa'), file('two.ipa')]),
      {
        onPrompt: scripted()
      }
    ).result
    expect(result.status === 'failed' && result.error.code).toBe(
      ErrorCode.AppIdQuotaExceeded
    )
    expect(h.apple.calls.provisioned).toEqual([])
  })

  it.each([
    ['approves', true, { kind: 'user-approved' }],
    ['declines', false, undefined]
  ])(
    'asks before sharing the certificate with an imported SideStore; the user %s',
    async (_label, answer, trust) => {
      const h = createHarness({
        signerIds: { 'mine.ipa': 'com.SideStore.SideStore' }
      })
      const prompts = scripted({ [PromptKind.ShareCertificate]: () => answer })
      const result = await h.engine.installApps(install([file('mine.ipa')]), {
        onPrompt: prompts
      }).result
      expect(result.status).toBe('completed')
      expect(prompts.asked.map((p) => p.kind)).toEqual([
        PromptKind.ShareCertificate
      ])
      expect(
        result.status === 'completed' && result.state.apps[0]?.trust
      ).toEqual(trust)
      expect(sharesCertificate(h.signer.calls.signed[0])).toBe(answer)
      expect(h.devices.calls.installs).toHaveLength(1)
    }
  )

  it('asks before sharing the certificate with an imported AltStore Classic', async () => {
    const h = createHarness({
      signerIds: { 'altstore.ipa': 'com.rileytestut.AltStore' }
    })
    const prompts = scripted({ [PromptKind.ShareCertificate]: () => true })
    const result = await h.engine.installApps(install([file('altstore.ipa')]), {
      onPrompt: prompts
    }).result

    expect(result.status).toBe('completed')
    expect(prompts.asked.map((prompt) => prompt.kind)).toEqual([
      PromptKind.ShareCertificate
    ])
    expect(sharesCertificate(h.signer.calls.signed[0])).toBe(true)
  })

  it('shares the certificate with a checksum-verified catalog AltStore Classic without asking again', async () => {
    const h = createHarness({
      signerIds: { 'altstore-classic.ipa': 'com.rileytestut.AltStore' }
    })
    const prompts = scripted()
    const result = await h.engine.installApps(
      install([{ kind: 'catalog', appId: 'altstore-classic' }]),
      { onPrompt: prompts }
    ).result

    expect(result.status).toBe('completed')
    expect(prompts.asked).toEqual([])
    expect(
      result.status === 'completed' && result.state.apps[0]?.trust
    ).toMatchObject({ kind: 'catalog', appId: 'altstore-classic' })
    expect(sharesCertificate(h.signer.calls.signed[0])).toBe(true)
  })

  it('does not ask to share the certificate when an imported store is only saved', async () => {
    const h = createHarness({
      signerIds: { 'altstore.ipa': 'com.rileytestut.AltStore' }
    })
    const prompts = scripted()
    const result = await h.engine.installApps(
      {
        ...install([file('altstore.ipa')]),
        save: { folder: '/Users/me/Signed', apps: [0] }
      },
      { onPrompt: prompts }
    ).result

    expect(result.status).toBe('completed')
    expect(prompts.asked).toEqual([])
    expect(sharesCertificate(h.signer.calls.signed[0])).toBe(false)
    expect(h.saved.map(({ folder, name }) => ({ folder, name }))).toEqual([
      { folder: '/Users/me/Signed', name: 'App.ipa' }
    ])
    expect(h.devices.calls.installs).toEqual([])
  })

  it('does not ask when an imported IPA only claims a SideStore bundle ID without holding SideStore', async () => {
    // LiveContainer without the SideStore framework has nowhere to put the certificate.
    const h = createHarness({
      signerIds: { 'lc.ipa': 'com.kdt.livecontainer' }
    })
    h.signer.signer.bundles = async () => [
      {
        path: '',
        kind: 'app',
        identifier: 'com.kdt.livecontainer',
        infoPlist: {},
        executable: 'x',
        depth: 0
      } as never
    ]
    const prompts = scripted()
    const result = await h.engine.installApps(install([file('lc.ipa')]), {
      onPrompt: prompts
    }).result
    expect(result.status).toBe('completed')
    expect(prompts.asked).toEqual([])
    expect(sharesCertificate(h.signer.calls.signed[0])).toBe(false)
  })

  describe('to an Apple TV', () => {
    const appleTv = (families: number[]) => {
      const h = createHarness({ device: { deviceClass: 'AppleTV' } })
      h.signer.signer.inspect = async () => {
        const inspection = inspectionFor('com.example.tv')

        return {
          ...inspection,
          app: { ...inspection.app, deviceFamilies: families }
        }
      }
      return h
    }

    it('registers and provisions a tvOS app under tvos', async () => {
      const h = appleTv([DeviceFamily.AppleTV])
      const result = await h.engine.installApps(install([file('tv.ipa')]), {
        onPrompt: scripted()
      }).result

      expect(result.status).toBe('completed')
      expect(h.apple.calls.registeredPlatforms).toEqual(['tvos'])
      expect(h.apple.calls.provisioned[0]?.device.platform).toBe('tvos')
      expect(h.devices.calls.installs).toHaveLength(1)
    })

    it('refuses an iPhone app before any Apple call', async () => {
      const h = appleTv([DeviceFamily.IPhone])
      const result = await h.engine.installApps(install([file('one.ipa')]), {
        onPrompt: scripted()
      }).result

      expect(result.status === 'failed' && result.error.code).toBe(
        ErrorCode.UnsupportedDevice
      )
      expect(h.apple.calls.sessions).toBe(0)
    })
  })

  it('provisions an iPhone under ios', async () => {
    const h = createHarness()
    await h.engine.installApps(install([file('one.ipa')]), {
      onPrompt: scripted()
    }).result

    expect(h.apple.calls.registeredPlatforms).toEqual(['ios'])
    expect(h.apple.calls.provisioned[0]?.device.platform).toBe('ios')
  })

  it('stops at the inspect step of an app the device cannot run, before any Apple call', async () => {
    const h = createHarness({ device: { deviceClass: 'iPhone' } })
    h.signer.signer.inspect = async (source) => {
      const inspection = inspectionFor('com.example.app')
      const deviceFamilies =
        source.name === 'ipad.ipa'
          ? [DeviceFamily.IPad]
          : inspection.app.deviceFamilies

      return { ...inspection, app: { ...inspection.app, deviceFamilies } }
    }
    const result = await h.engine.installApps(
      install([file('one.ipa'), file('ipad.ipa')]),
      {
        onPrompt: scripted()
      }
    ).result

    expect(result.status === 'failed' && result.failedStep).toBe('inspect-1')
    expect(result.status === 'failed' && result.error).toMatchObject({
      code: ErrorCode.UnsupportedDevice,
      data: { deviceFamilies: [DeviceFamily.IPad], deviceClass: 'iPhone' }
    })
    expect(h.apple.calls.sessions).toBe(0)
    expect(h.apple.calls.provisioned).toEqual([])
    expect(h.devices.calls.installs).toEqual([])
  })

  it('cancels an in-flight Apple session resume as a cancelled run', async () => {
    const h = createHarness()
    let waiting = false
    h.apple.apple.resume = (_id, options) =>
      new Promise<never>((_resolve, reject) => {
        if (options?.signal?.aborted) {
          reject(options.signal.reason)
          return
        }
        waiting = true
        options?.signal?.addEventListener(
          'abort',
          () => reject(options.signal?.reason),
          { once: true }
        )
      })
    const run = h.engine.installApps(install([file('one.ipa')]), {
      onPrompt: scripted()
    })
    await vi.waitFor(() => expect(waiting).toBe(true))
    run.cancel()

    await expect(run.result).resolves.toMatchObject({ status: 'cancelled' })
  })

  it('refuses an empty list', () => {
    const h = createHarness()
    expect(() => h.engine.installApps(install([]))).toThrow()
  })

  it('saves the apps marked to save in the folder picked, signed without the private key, and installs the others', async () => {
    const h = createHarness()
    const result = await h.engine.installApps(
      {
        ...install([{ kind: 'catalog', appId: 'sidestore' }, file('one.ipa')]),
        save: { folder: '/Users/me/Signed', apps: [0] }
      },
      { onPrompt: scripted() }
    ).result

    expect(result.status).toBe('completed')
    expect(h.saved.map(({ folder, name }) => ({ folder, name }))).toEqual([
      { folder: '/Users/me/Signed', name: 'App.ipa' }
    ])
    expect(h.devices.calls.installs).toHaveLength(1)
    // SideStore saved to a folder doesn't carry the certificate's private key, nor gets a pairing file.
    expect(sharesCertificate(h.signer.calls.signed[0])).toBe(false)
    expect(h.devices.calls.placed).toEqual([])
    expect(h.scratch.keys.size).toBe(0)
    if (result.status !== 'completed') return
    expect(result.state.apps[0]?.savedTo).toBe('/Users/me/Signed/App.ipa')
    expect(result.state.apps[0]?.installed).toBeUndefined()
  })
})
