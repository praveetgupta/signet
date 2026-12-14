import { describe, expect, it, vi } from 'vitest'

import {
  createFakeEngine,
  type FakeState,
  TEAMS
} from '@rpc/__tests__/fake-engine.ts'
import { createEngineClient } from '@rpc/application/client.ts'
import { createRpcServer } from '@rpc/application/server.ts'
import { PROTOCOL_VERSION } from '@rpc/domain/protocol/common.ts'
import { messageSchema } from '@rpc/domain/protocol/messages.ts'
import type { ExternalIpa } from '@rpc/domain/protocol/types.ts'
import type { RemoteRunHandle, Wire } from '@rpc/domain/types.ts'
import { createMemoryTransportPair } from '@rpc/infrastructure/memory-transport.ts'
import type {
  DeviceWatchEvent,
  InstallState,
  PairableWatchEvent,
  PipelineResult,
  RunEvent,
  RunHandle
} from '@signet/installer'
import { bytesFileSource, ErrorCode, SignetError } from '@signet/kernel'

const IPA_BYTES = new Uint8Array([1, 2, 3, 4])
const ACCOUNT = { udid: 'UDID1', accountId: 'acct' }
const FILE_APP = { kind: 'file', fileId: 'file-my-app' } as const

const setup = (
  chooseSaveFolder: () => Promise<string | undefined> = async () =>
    '/Users/me/Signed apps'
) => {
  const [serverEnd, clientEnd] = createMemoryTransportPair()
  const { engine, control } = createFakeEngine()
  const resolveIpa = vi.fn(async (ipa: ExternalIpa, _signal: AbortSignal) =>
    bytesFileSource(
      ipa.kind === 'file' ? 'My App.ipa' : 'download.ipa',
      IPA_BYTES
    )
  )
  const server = createRpcServer({
    engine,
    transport: serverEnd,
    resolveIpa,
    chooseSaveFolder
  })
  const client = createEngineClient(clientEnd)

  return { client, server, engine, control, resolveIpa, serverEnd, clientEnd }
}

/** Resolves when the run asks its next question. */
const nextPrompt = <S>(handle: RemoteRunHandle<S>) =>
  new Promise<void>((resolve) => {
    const stop = handle.subscribe((event) => {
      if (event.type !== 'prompt') return
      queueMicrotask(() => stop())
      resolve()
    })
  })

const installApps = (
  client: ReturnType<typeof setup>['client'],
  options?: Parameters<typeof client.installApps>[1]
) => client.installApps({ ...ACCOUNT, apps: [FILE_APP] }, options)

/** A raw peer: what the other side sent, and a way to send anything back. */
const rawPeer = (end: ReturnType<typeof createMemoryTransportPair>[number]) => {
  const received: Record<string, unknown>[] = []
  end.onMessage((message) => received.push(message as Record<string, unknown>))
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  return { received, send: end.send, settle }
}

const neverUntilAborted =
  (onStart: () => void, onAbort: () => void) => (signal?: AbortSignal) =>
    new Promise<never>(() => {
      onStart()
      signal?.addEventListener('abort', onAbort, { once: true })
    })

describe('queries', () => {
  it("answers queries with the Engine's values, Dates included", async () => {
    const { client } = setup()
    expect(await client.listDevices()).toEqual([
      { udid: 'UDID1', connection: 'USB' }
    ])
    expect(await client.listTeams('acct')).toEqual(TEAMS)
    expect(await client.recommendedChannel('sidestore', '26.4')).toBe('nightly')
    expect(await client.appIcon('https://icons.example.com/app.png')).toBe(
      'data:image/png;base64,aW50ZXJmYWNl'
    )
    expect(
      await client.appIcon('https://icons.example.com/missing.png')
    ).toBeUndefined()
    expect(await client.appIdQuota({ accountId: 'acct' })).toEqual({
      query: { accountId: 'acct' }
    })
    const { certificates } = await client.listCertificates({
      accountId: 'acct'
    })
    expect(certificates[0]?.expiresAt).toBeInstanceOf(Date)
  })

  it('resolves a named IPA on the server; catalog apps stay catalog sources', async () => {
    const { client, control, resolveIpa } = setup()
    await client.planInstall({ ...ACCOUNT, source: FILE_APP })
    await client.planInstall({
      ...ACCOUNT,
      source: {
        kind: 'catalog',
        appId: 'sidestore',
        version: '20000.0.0',
        releaseVersion: 'v2.0'
      }
    })

    expect(resolveIpa).toHaveBeenCalledTimes(1)
    expect(resolveIpa.mock.calls[0]?.[0]).toEqual(FILE_APP)
    const [file, catalog] = control.planned as {
      source: { kind: string; file?: { name: string } }
    }[]
    expect(file?.source.file?.name).toBe('My App.ipa')
    expect(catalog?.source).toEqual({
      kind: 'catalog',
      appId: 'sidestore',
      version: '20000.0.0',
      releaseVersion: 'v2.0'
    })
  })

  it('cancels a slow plan query on the Engine side when the caller aborts', async () => {
    const { client, engine } = setup()
    let serverStarted: () => void = () => {}
    const started = new Promise<void>((resolve) => {
      serverStarted = resolve
    })
    let serverAborted = false
    engine.planInstall = (_input, options) =>
      new Promise(() => {
        serverStarted()
        options?.signal?.addEventListener(
          'abort',
          () => {
            serverAborted = true
          },
          { once: true }
        )
      })
    const controller = new AbortController()
    const pending = client.planInstall(
      { ...ACCOUNT, source: FILE_APP },
      { signal: controller.signal }
    )
    await started
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(serverAborted).toBe(true))
  })

  it('cancels a slow icon query on the Engine side when the caller aborts', async () => {
    const { client, engine } = setup()
    let serverStarted: () => void = () => {}
    const started = new Promise<void>((resolve) => {
      serverStarted = resolve
    })
    let serverAborted = false
    engine.appIcon = (_url, signal) =>
      new Promise(() => {
        serverStarted()
        signal?.addEventListener(
          'abort',
          () => {
            serverAborted = true
          },
          { once: true }
        )
      })
    const controller = new AbortController()
    const pending = client.appIcon(
      'https://icons.example.com/app.png',
      controller.signal
    )
    await started
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(serverAborted).toBe(true))
  })

  it('cancels catalog and source queries on the Engine side when the caller aborts', async () => {
    const { client, engine } = setup()
    let started = 0
    let aborted = 0
    const waitForAbort = neverUntilAborted(
      () => {
        started++
      },
      () => {
        aborted++
      }
    )
    engine.catalogApps = (signal) => waitForAbort(signal)
    engine.catalogReleases = (_appId, _channel, signal) => waitForAbort(signal)
    engine.recommendedChannel = (_appId, _iosVersion, signal) =>
      waitForAbort(signal)
    engine.listSources = (signal) => waitForAbort(signal)
    engine.sourceApps = (signal) => waitForAbort(signal)
    engine.checkSource = (_url, signal) => waitForAbort(signal)
    engine.addSource = (_url, signal) => waitForAbort(signal)
    engine.refreshSources = (_id, signal) => waitForAbort(signal)
    const controller = new AbortController()
    const pending = [
      client.catalogApps(controller.signal),
      client.catalogReleases('sidestore', undefined, controller.signal),
      client.recommendedChannel('sidestore', '26.4', controller.signal),
      client.listSources(controller.signal),
      client.sourceApps(controller.signal),
      client.checkSource('https://example.com/apps.json', controller.signal),
      client.addSource('https://example.com/apps.json', controller.signal),
      client.refreshSources(undefined, controller.signal)
    ]
    await vi.waitFor(() => expect(started).toBe(8))
    controller.abort()

    for (const query of pending)
      await expect(query).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(aborted).toBe(8))
  })

  it('cancels Apple-backed queries on the Engine side when the caller aborts', async () => {
    const { client, engine } = setup()
    let started = 0
    let aborted = 0
    const waitForAbort = neverUntilAborted(
      () => {
        started++
      },
      () => {
        aborted++
      }
    )
    engine.listTeams = (_accountId, signal) => waitForAbort(signal)
    engine.appIdQuota = (_query, signal) => waitForAbort(signal)
    engine.listCertificates = (_query, signal) => waitForAbort(signal)
    engine.registeredDevices = (_query, signal) => waitForAbort(signal)
    engine.refreshPlan = (_query, signal) => waitForAbort(signal)
    engine.checkSideStore = (_query, signal) => waitForAbort(signal)
    const controller = new AbortController()
    const teamQuery = { accountId: 'account', teamId: 'TEAM' }
    const pending = [
      client.listTeams('account', controller.signal),
      client.appIdQuota(teamQuery, controller.signal),
      client.listCertificates(teamQuery, controller.signal),
      client.registeredDevices(teamQuery, controller.signal),
      client.refreshPlan(
        { udid: 'udid', accountId: 'account', bundleIds: ['com.example.app'] },
        controller.signal
      ),
      client.checkSideStore(
        { udid: 'udid', accountId: 'account' },
        controller.signal
      )
    ]
    await vi.waitFor(() => expect(started).toBe(6))
    controller.abort()

    for (const query of pending)
      await expect(query).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(aborted).toBe(6))
  })

  it('reports download progress inside a plan query to its caller only', async () => {
    const { client } = setup()
    const progress: {
      received: number
      total?: number | undefined
      complete?: boolean | undefined
    }[] = []

    await client.planInstall(
      { ...ACCOUNT, source: FILE_APP },
      { onProgress: (update) => progress.push({ ...update }) }
    )

    expect(progress).toEqual([
      { received: 1, total: 2 },
      { received: 2, total: 2, complete: true }
    ])
  })

  it('sends completion when the download never had a total', async () => {
    const { client, engine } = setup()
    const planned = await client.planInstall({ ...ACCOUNT, source: FILE_APP })
    vi.spyOn(engine, 'planInstall').mockImplementation(
      async (_input, options) => {
        options?.onProgress?.({ received: 2 })
        options?.onProgress?.({ received: 2, complete: true })
        return planned
      }
    )
    const progress: { received: number; complete?: boolean | undefined }[] = []

    await client.planInstall(
      { ...ACCOUNT, source: FILE_APP },
      { onProgress: (update) => progress.push({ ...update }) }
    )

    expect(progress).toEqual([{ received: 2 }, { received: 2, complete: true }])
  })

  it('throttles intermediate byte counts but sends completion at once', async () => {
    const { client, engine } = setup()
    const planned = await client.planInstall({ ...ACCOUNT, source: FILE_APP })
    vi.spyOn(engine, 'planInstall').mockImplementation(
      async (_input, options) => {
        for (const received of [1, 2, 3, 4])
          options?.onProgress?.(
            received === 4
              ? { received, total: 4, complete: true }
              : { received, total: 4 }
          )
        return planned
      }
    )
    const progress: number[] = []

    await client.planInstall(
      { ...ACCOUNT, source: FILE_APP },
      { onProgress: (update) => progress.push(update.received) }
    )

    expect(progress).toEqual([1, 4])
  })

  it('brings errors back as SignetErrors with code, data and cause', async () => {
    const { client } = setup()
    const error = await client
      .deviceStatus('UDID1')
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SignetError)
    expect(error).toMatchObject({
      code: ErrorCode.DeviceLocked,
      data: { udid: 'UDID1' }
    })
    expect((error as SignetError).cause).toMatchObject({
      code: ErrorCode.Offline,
      message: 'lockdown went away'
    })
    expect(client.classify(error).code).toBe(ErrorCode.DeviceLocked)
  })

  it('signs out through the Engine, and brings its failure back with the code', async () => {
    const { client, control } = setup()
    await client.signOut('acct')
    expect(control.signedOut).toEqual(['acct'])
    await expect(client.signOut('someone else')).rejects.toMatchObject({
      code: ErrorCode.AccountNotFound
    })
  })

  it('pairs a device through the Engine and answers with its status', async () => {
    const { client, control } = setup()
    expect(await client.pairDevice('UDID1')).toMatchObject({ locked: false })
    expect(control.paired).toEqual(['UDID1'])
  })

  it('refuses an IPA URL that is not HTTPS', async () => {
    const { client } = setup()
    await expect(
      client.planInstall({
        ...ACCOUNT,
        source: { kind: 'url', url: 'http://example.com/a.ipa' }
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('refuses a malformed direct-download checksum', async () => {
    const { client } = setup()
    await expect(
      client.planInstall({
        ...ACCOUNT,
        source: {
          kind: 'url',
          url: 'https://example.com/a.ipa',
          sha256: 'not-a-sha256'
        }
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('bounds oversized links, identifiers and batches before they reach the Engine', async () => {
    const { client } = setup()
    const longUrl = `https://example.com/${'a'.repeat(4096)}.ipa`

    await expect(
      client.planInstall({
        ...ACCOUNT,
        source: { kind: 'url', url: longUrl }
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
    await expect(
      client.appIdQuota({ accountId: 'a'.repeat(129) })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
    await expect(
      client.installApps({
        ...ACCOUNT,
        apps: Array.from({ length: 101 }, () => FILE_APP)
      }).result
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
    await expect(
      client.refreshApps({
        ...ACCOUNT,
        profiles: Array.from({ length: 201 }, () => 'dev.example.app'),
        apps: []
      }).result
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('refuses credentials embedded in download and source links', async () => {
    const { client } = setup()
    await expect(
      client.planInstall({
        ...ACCOUNT,
        source: {
          kind: 'url',
          url: 'https://user:secret@example.com/a.ipa'
        }
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
    await expect(
      client.checkSource('https://user:secret@example.com/apps.json')
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('reads and changes what a team holds through the Engine (Developer Portal)', async () => {
    const { client } = setup()
    const query = { accountId: 'acct' }

    await client.revokeCertificate(query, 'AA')
    await client.deleteAppId(query, 'APPID1')
    expect((await client.appGroups(query)).groups).toEqual([])
    expect((await client.registeredDevices(query)).devices).toEqual([
      { udid: 'UDID1', name: 'iPhone' }
    ])
    const [profile] = await client.deviceProfiles('UDID1')
    expect(profile?.expiresAt).toBeInstanceOf(Date)
    await client.removeDeviceProfiles('UDID1', ['P1'])
    await expect(
      client.removeDeviceProfiles(
        'UDID1',
        Array.from({ length: 501 }, (_, index) => `P${index}`)
      )
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('reads and changes pairing files per app through the Engine; a path too long is refused', async () => {
    const { client } = setup()
    const query = { udid: 'UDID1', teamIds: ['TEAM'] }

    const [sideStore] = await client.pairingFiles(query)
    expect(sideStore?.placedAt).toBeInstanceOf(Date)
    await client.placeAppPairing({ ...query, bundleId: 'com.example.game' })
    await client.placeAppPairing({
      ...query,
      bundleId: 'com.example.game',
      path: 'Documents/pairingFile.plist'
    })
    await client.removeAppPairing({ ...query, bundleId: 'com.example.game' })
    await client.newRemotePairing(query)
    expect(await client.devicePairingFile('UDID1')).toBe('<plist/>')
    await expect(
      client.placeAppPairing({
        ...query,
        bundleId: 'com.example.game',
        path: `Documents/${'a'.repeat(300)}.plist`
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('saves into the folder the host’s dialog gave, never a path from the page', async () => {
    const { client, control } = setup()

    const folder = await client.chooseSaveFolder()
    expect(folder?.name).toBe('Signed apps')
    void client.installApps({
      ...ACCOUNT,
      apps: [FILE_APP],
      save: { folderId: folder?.id ?? '', apps: [0, 5] }
    })
    await vi.waitFor(() => expect(control.appInputs).toHaveLength(1))
    expect(control.appInputs.at(-1)?.save).toEqual({
      folder: '/Users/me/Signed apps',
      apps: [0]
    })

    await expect(
      client.installApps({
        ...ACCOUNT,
        apps: [FILE_APP],
        save: { folderId: '/etc', apps: [0] }
      }).result
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('answers with no folder when the dialog is cancelled', async () => {
    const { client } = setup(async () => undefined)

    expect(await client.chooseSaveFolder()).toBeUndefined()
  })

  it('exports and imports a .p12 through the Engine; an empty or huge file is refused', async () => {
    const { client } = setup()
    const team = { accountId: 'acct' }

    expect(await client.exportCertificate(team, 'secret')).toEqual(
      new Uint8Array([0x30, 0x01])
    )
    expect(
      await client.importCertificate(team, new Uint8Array([0x30]), 'sidestore')
    ).toEqual({ serialNumber: 'SERIAL1' })
    for (const bytes of [new Uint8Array(), new Uint8Array(300 * 1024)])
      await expect(
        client.importCertificate(team, bytes, 'sidestore')
      ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('manages app sources through the Engine, over public https only', async () => {
    const { client } = setup()
    const url = 'https://example.com/apps.json'

    expect((await client.checkSource(url)).url).toBe(url)
    expect(await client.addSource(url)).toMatchObject({
      id: url,
      builtin: false
    })
    await client.setSourceEnabled(url, false)
    await client.removeSource(url)
    expect(await client.refreshSources()).toEqual([])
    await expect(
      client.checkSource('http://example.com/apps.json')
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })

  it('manages anisette servers through the Engine; a chosen server must be an http(s) address', async () => {
    const { client } = setup()
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- a server the user runs at home may be plain HTTP
    const home = { name: 'Home', address: 'http://192.168.1.20:6969' }

    expect((await client.anisetteServers()).choice).toEqual({
      mode: 'automatic'
    })
    await client.addAnisetteServer(home)
    await client.updateAnisetteServer(home.address, home)
    await client.chooseAnisetteServer({ mode: 'chosen', server: home })
    await client.removeAnisetteServer(home.address)
    await client.updateAnisetteServerList()
    expect(await client.testAnisetteServer(home.address)).toEqual({
      address: home.address,
      ok: true,
      latencyMs: 120
    })
    await expect(
      client.chooseAnisetteServer({
        mode: 'chosen',
        server: { name: 'Bad', address: 'ftp://example.com' }
      })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRpcMessage })
  })
})

describe('runs', () => {
  it('streams events and a prompt, takes the answer and ends with the state, without file handles', async () => {
    const { client } = setup()
    const handle = installApps(client)
    const events: string[] = []
    handle.subscribe((event) => events.push(event.type))

    await nextPrompt(handle)
    expect(handle.pending()).toEqual({
      kind: 'apple.choose_team',
      data: { teams: TEAMS }
    })
    handle.answer('TEAM1')
    expect(handle.pending()).toBeUndefined()

    const result = await handle.result
    expect(result.status).toBe('completed')
    const state = (result as unknown as { state: Wire<FakeState> }).state
    expect(state).toMatchObject({
      prepared: true,
      teamId: 'TEAM1',
      installed: true
    })
    expect(state.apps[0]).toEqual({
      kind: 'file',
      file: { name: 'My App.ipa', size: IPA_BYTES.length },
      origin: { kind: 'file', name: 'My App.ipa' }
    })
    expect(events).toContain('step-progress')
    expect(events).toContain('prompt')
    expect(events.at(-1)).toBe('progress')

    const replayed: string[] = []
    handle.subscribe((event) => replayed.push(event.type))
    expect(replayed).toEqual(events)
  })

  it("carries a step's details to the UI intact", async () => {
    const { client } = setup()
    const handle = installApps(client)
    const details: RunEvent[] = []
    handle.subscribe((event) => {
      if (event.type === 'step-detail') details.push(event)
    })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(details).toEqual([
      {
        type: 'step-detail',
        stepId: 'prepare',
        detail: { kind: 'app', name: 'My App', version: '1.2', extensions: 2 }
      },
      {
        type: 'step-detail',
        stepId: 'prepare',
        detail: {
          kind: 'pairing',
          apps: ['SideStore', 'StikDebug'],
          remote: true
        }
      }
    ])
  })

  it('refuses a step detail that does not match its kind', () => {
    const event = (detail: unknown) => ({
      v: PROTOCOL_VERSION,
      type: 'run-event',
      runId: 'run-1',
      event: { type: 'step-detail', stepId: 'app-ids', detail }
    })
    expect(
      messageSchema.safeParse(
        event({ kind: 'app-ids', created: 1, reused: 0, left: 9 })
      ).success
    ).toBe(true)
    expect(
      messageSchema.safeParse(
        event({
          kind: 'download',
          bytes: 1,
          cached: false,
          verified: false
        })
      ).success
    ).toBe(true)
    for (const invalid of [
      { kind: 'app-ids', created: -1, reused: 0, left: 9 },
      { kind: 'app-ids', created: 1.5, reused: 0, left: 9 },
      { kind: 'session', how: 'guessed' },
      { kind: 'pairing', apps: [1] },
      { kind: 'release', version: '1.0' },
      { kind: 'download', bytes: 1, cached: false, verified: 'yes' },
      { kind: 'unknown' }
    ])
      expect(messageSchema.safeParse(event(invalid)).success).toBe(false)
  })

  it('starts a sign-in with the Apple ID only, announcing its steps first', async () => {
    const { client, control } = setup()
    const handle = client.signIn({ appleId: 'someone@example.com' })
    const events: RunEvent[] = []
    handle.subscribe((event) => events.push(event))
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(control.signIns).toEqual([{ appleId: 'someone@example.com' }])
    expect(events[0]).toEqual({
      type: 'run-started',
      pipelineId: 'fake.install',
      steps: [
        { stepId: 'prepare', labelKey: 'step.prepare' },
        { stepId: 'choose-team', labelKey: 'step.team' },
        { stepId: 'install', labelKey: 'step.install' }
      ],
      completed: [],
      fraction: 0
    })
  })

  it('checks SideStore, then repairs it with the fixes it needs', async () => {
    const { client, control } = setup()
    const found = await client.checkSideStore(ACCOUNT)
    const handle = client.repairSideStore({
      ...ACCOUNT,
      bundleId: 'dev.signet.my-store',
      customize: {
        bundleId: 'dev.signet.my-store',
        displayName: 'My SideStore'
      },
      reinstall: false,
      profile: false,
      pairing: true
    })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(found.sideStore?.pairing).toBe('missing')
    expect(control.repairInputs[0]).toMatchObject({
      pairing: true,
      bundleId: 'dev.signet.my-store',
      customize: {
        bundleId: 'dev.signet.my-store',
        displayName: 'My SideStore'
      }
    })
  })

  it('plans a refresh, then refreshes profiles and installs the kept IPAs again', async () => {
    const { client, control, resolveIpa } = setup()
    const decisions = await client.refreshPlan({
      ...ACCOUNT,
      bundleIds: ['com.app.TEAM']
    })
    const handle = client.refreshApps({
      ...ACCOUNT,
      profiles: ['com.app.TEAM'],
      apps: [{ kind: 'installed', bundleId: 'com.other.TEAM' }]
    })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(decisions).toEqual([{ bundleId: 'com.app.TEAM', kind: 'profile' }])
    expect(resolveIpa).not.toHaveBeenCalled()
    expect(control.refreshInputs[0]?.profiles).toEqual(['com.app.TEAM'])
    expect(control.refreshInputs[0]?.apps.map((app) => app.kind)).toEqual([
      'installed'
    ])
  })

  it('carries every app of a preload into the run, with URLs still undownloaded', async () => {
    const { client, control, resolveIpa } = setup()
    const url = { kind: 'url', url: 'https://example.com/a.ipa' } as const
    const handle = client.installApps({
      ...ACCOUNT,
      apps: [url, { kind: 'catalog', appId: 'sidestore' }]
    })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(resolveIpa).not.toHaveBeenCalled()
    expect(control.appInputs[0]?.apps.map((app) => app.kind)).toEqual([
      'url',
      'catalog'
    ])
  })

  it('carries a replacement file’s app and version requirements into the run', async () => {
    const { client, control } = setup()
    const handle = client.installApps({
      ...ACCOUNT,
      apps: [
        {
          kind: 'file',
          fileId: 'file-app',
          replaces: 'com.example.app',
          version: '2.0'
        }
      ]
    })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result

    expect(control.appInputs[0]?.apps[0]).toMatchObject({
      kind: 'file',
      replaces: 'com.example.app',
      version: '2.0'
    })
  })

  it('refuses to answer when no question waits, like the Engine', () => {
    const { client } = setup()
    const handle = installApps(client)
    expect(() => handle.answer('TEAM1')).toThrow(
      expect.objectContaining({ code: ErrorCode.Unexpected })
    )
    handle.cancel()
  })

  it('declines: the run fails with installer.prompt_cancelled at that step', async () => {
    const { client } = setup()
    const handle = installApps(client)
    await nextPrompt(handle)
    handle.decline()

    const result = await handle.result
    expect(result).toMatchObject({
      status: 'failed',
      failedStep: 'choose-team'
    })
    expect(result.status === 'failed' && result.error).toMatchObject({
      code: ErrorCode.PromptCancelled
    })
  })

  it('passes cancellation to a run handle still being created', async () => {
    const { client, engine, resolveIpa } = setup()
    let inputsReady: () => void = () => {}
    const inputs = new Promise<void>((resolve) => {
      inputsReady = resolve
    })
    let started: () => void = () => {}
    const starting = new Promise<void>((resolve) => {
      started = resolve
    })
    resolveIpa.mockImplementation(async (_ipa, signal) => {
      started()
      await inputs
      signal.throwIfAborted()
      return bytesFileSource('My App.ipa', IPA_BYTES)
    })

    let finish: (result: PipelineResult<InstallState>) => void = () => {}
    const result = new Promise<PipelineResult<InstallState>>((resolve) => {
      finish = resolve
    })
    const cancel = vi.fn(() =>
      finish({
        status: 'cancelled',
        checkpoint: {
          pipelineId: 'fake.install',
          completed: [],
          state: { udid: 'UDID1', accountId: 'acct', apps: [] }
        }
      })
    )
    const slowHandle: RunHandle<InstallState> = {
      subscribe: () => () => {},
      pending: () => undefined,
      answer: () => {},
      decline: () => {},
      cancel,
      result
    }
    engine.installApps = () => slowHandle

    const handle = installApps(client)
    await starting
    handle.cancel()
    inputsReady()

    await vi.waitFor(() => expect(cancel).toHaveBeenCalled())
    await expect(handle.result).resolves.toMatchObject({ status: 'cancelled' })
  })

  it('cancels through the handle and through an AbortSignal', async () => {
    const { client } = setup()
    const handle = installApps(client)
    await nextPrompt(handle)
    handle.cancel()
    const result = await handle.result
    expect(result).toMatchObject({
      status: 'cancelled',
      checkpoint: { completed: ['prepare'] }
    })

    const controller = new AbortController()
    const aborted = installApps(client, { signal: controller.signal })
    await nextPrompt(aborted)
    controller.abort()
    expect((await aborted.result).status).toBe('cancelled')
  })

  it('resumes a failed run from its checkpoint, once', async () => {
    const { client, control } = setup()
    control.installFailures = 1
    const first = installApps(client)
    const failures: unknown[] = []
    first.subscribe(
      (event) => event.type === 'step-failed' && failures.push(event.error)
    )
    await nextPrompt(first)
    first.answer('TEAM1')

    const failed = await first.result
    if (failed.status !== 'failed')
      throw new Error(`expected a failure, got ${failed.status}`)
    expect(failed.error).toMatchObject({
      code: ErrorCode.InstallFailed,
      data: { bundleId: 'com.example.app' }
    })
    expect(failures[0]).toBeInstanceOf(SignetError)
    expect(failed.checkpoint).toMatchObject({
      pipelineId: 'fake.install',
      completed: ['prepare', 'choose-team']
    })

    const resumed = installApps(client, { resume: failed.checkpoint })
    const asked: string[] = []
    resumed.subscribe(
      (event) => event.type === 'prompt' && asked.push(event.request.kind)
    )
    expect(await resumed.result).toMatchObject({
      status: 'completed',
      state: { teamId: 'TEAM1', installed: true }
    })
    expect(asked).toEqual([])
    // The Engine resumed from its own state, file handle included.
    const resume = control.runs.at(-1)?.options.resume
    expect(
      typeof resume?.state.apps[0]?.kind === 'string' && resume.state.apps[0]
    ).toMatchObject({ kind: 'file' })

    await expect(
      installApps(client, { resume: failed.checkpoint }).result
    ).rejects.toMatchObject({
      code: ErrorCode.InvalidRpcMessage
    })
  })

  it('will not resume a checkpoint with another command', async () => {
    const { client } = setup()
    const handle = installApps(client)
    await nextPrompt(handle)
    handle.cancel()
    const result = await handle.result
    if (result.status !== 'cancelled')
      throw new Error('expected a cancelled run')

    const other = client.installSideStore(
      { ...ACCOUNT, variant: 'sidestore' },
      { resume: result.checkpoint }
    )
    await expect(other.result).rejects.toMatchObject({
      code: ErrorCode.InvalidRpcMessage
    })
  })

  it('marks an input-resolution failure with the app it belongs to', async () => {
    const { client, engine } = setup()
    engine.installedSource = async () => {
      throw new SignetError(ErrorCode.KeptIpaMissing)
    }

    await expect(
      client.refreshApps({
        ...ACCOUNT,
        profiles: [],
        apps: [
          { kind: 'catalog', appId: 'sidestore' },
          { kind: 'installed', bundleId: 'com.other.TEAM' }
        ]
      }).result
    ).rejects.toMatchObject({
      code: ErrorCode.KeptIpaMissing,
      data: { sourceIndex: 1 }
    })
  })

  it('rejects the result when the command cannot start', async () => {
    const { client } = setup()
    await expect(client.placePairing(ACCOUNT).result).rejects.toMatchObject({
      code: ErrorCode.TeamRequired,
      data: { accountId: 'acct' }
    })
  })
})

describe('device watch', () => {
  const IPAD = {
    udid: 'UDID2',
    deviceId: 2,
    connectionType: 'network' as const
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('streams the list, then attach and detach events, until unsubscribed', async () => {
    const { client, control } = setup()
    const events: DeviceWatchEvent[] = []
    const stop = client.watchDevices((event) => events.push(event))
    await vi.waitFor(() => expect(events).toHaveLength(1))
    expect(events[0]).toEqual({
      type: 'devices',
      devices: [{ udid: 'UDID1', deviceId: 1, connectionType: 'usb' }]
    })

    for (const watcher of control.watchers) {
      watcher({ type: 'attached', device: IPAD })
      watcher({ type: 'detached', deviceId: 1 })
    }
    await vi.waitFor(() => expect(events).toHaveLength(3))
    expect(events[1]).toEqual({ type: 'attached', device: IPAD })
    expect(events[2]).toEqual({ type: 'detached', deviceId: 1 })

    stop()
    await vi.waitFor(() => expect(control.watchers.size).toBe(0))
    stop()
    await settle()
    expect(events).toHaveLength(3)
  })

  it('streams Apple TVs and Vision Pros showing their pairing screen, and pairs one by code', async () => {
    const { client, control } = setup()
    const events: PairableWatchEvent[] = []
    const stop = client.watchPairableDevices((event) => events.push(event))
    await vi.waitFor(() => expect(control.pairableWatchers.size).toBe(1))
    const tv = {
      id: 'tv._remotepairing-manual-pairing._tcp.local',
      name: 'Living Room',
      model: 'AppleTV14,1',
      address: '192.0.2.20',
      port: 49_152
    }
    for (const watcher of control.pairableWatchers) {
      watcher({ kind: 'found', device: tv })
      watcher({ kind: 'denied' })
    }
    await vi.waitFor(() => expect(events).toHaveLength(2))
    expect(events).toEqual([{ kind: 'found', device: tv }, { kind: 'denied' }])
    stop()
    await vi.waitFor(() => expect(control.pairableWatchers.size).toBe(0))

    const handle = client.pairByCode({ target: tv })
    await nextPrompt(handle)
    handle.cancel()
    await handle.result
    expect(control.pairByCodeInputs).toEqual([{ target: tv }])
    expect(await client.codePairedDevices()).toEqual([
      { udid: 'TV-UDID', name: 'Living Room', model: 'AppleTV14,1' }
    ])
    await client.forgetCodePaired('TV-UDID')
    expect(control.forgotten).toEqual(['TV-UDID'])
  })

  it('ends the Engine subscription when the channel closes', async () => {
    const { client, control, clientEnd } = setup()
    client.watchDevices(() => {})
    await vi.waitFor(() => expect(control.watchers.size).toBe(1))
    clientEnd.close()
    await vi.waitFor(() => expect(control.watchers.size).toBe(0))
  })

  it('refuses a subscription id already in use, and an event that fails validation', async () => {
    const [serverEnd, clientEnd] = createMemoryTransportPair()
    const { engine, control } = createFakeEngine()
    createRpcServer({ engine, transport: serverEnd, resolveIpa: vi.fn() })
    const peer = rawPeer(clientEnd)
    const subscribe = {
      v: PROTOCOL_VERSION,
      type: 'subscribe',
      subscriptionId: 's1',
      topic: 'devices'
    }
    peer.send({ ...subscribe, id: 'a' })
    peer.send({ ...subscribe, id: 'b' })
    peer.send({ ...subscribe, id: 'c', subscriptionId: 's2', topic: 'apps' })
    await vi.waitFor(() =>
      expect(peer.received.length).toBeGreaterThanOrEqual(4)
    )

    const errors = peer.received.filter((message) => message.type === 'error')
    expect(errors.map((message) => message.id).sort()).toEqual(['b', 'c'])
    expect(control.watchers.size).toBe(1)
  })
})

describe('invalid messages', () => {
  it('server: answers malformed requests with rpc.invalid_message and never throws', async () => {
    const [serverEnd, clientEnd] = createMemoryTransportPair()
    const warn = vi.fn()
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn,
      error: vi.fn(),
      child: () => logger
    }
    createRpcServer({
      engine: createFakeEngine().engine,
      transport: serverEnd,
      resolveIpa: vi.fn(),
      logger
    })
    const peer = rawPeer(clientEnd)

    peer.send({
      v: PROTOCOL_VERSION,
      id: 'a',
      type: 'query',
      call: { method: 'deleteEverything', args: [] }
    })
    peer.send({
      v: 1,
      id: 'b',
      type: 'query',
      call: { method: 'listDevices', args: [] }
    })
    peer.send({
      v: PROTOCOL_VERSION,
      id: 'c',
      type: 'answer',
      runId: 'no-such-run',
      answer: 'x'
    })
    peer.send({ v: PROTOCOL_VERSION, type: 'query' })
    peer.send('garbage')
    await peer.settle()

    expect(peer.received.map((message) => [message.id, message.type])).toEqual([
      ['a', 'error'],
      ['b', 'error'],
      ['c', 'error']
    ])
    for (const message of peer.received) {
      expect(message.error).toMatchObject({ code: ErrorCode.InvalidRpcMessage })
    }
    expect(warn).toHaveBeenCalledTimes(4)
  })

  it('client: a malformed response rejects its request; one without an id is dropped', async () => {
    const [serverEnd, clientEnd] = createMemoryTransportPair()
    const client = createEngineClient(clientEnd)
    const peer = rawPeer(serverEnd)

    const devices = client.listDevices()
    await peer.settle()
    const id = peer.received[0]?.id
    peer.send({ v: PROTOCOL_VERSION, type: 'response', value: [] })
    peer.send({ v: PROTOCOL_VERSION, id, type: 'surprise' })

    await expect(devices).rejects.toMatchObject({
      code: ErrorCode.InvalidRpcMessage
    })
  })

  it('client: an unknown error code is invalid, not trusted', async () => {
    const [serverEnd, clientEnd] = createMemoryTransportPair()
    const client = createEngineClient(clientEnd)
    const peer = rawPeer(serverEnd)

    const devices = client.listDevices()
    await peer.settle()
    peer.send({
      v: PROTOCOL_VERSION,
      id: peer.received[0]?.id,
      type: 'error',
      error: { name: 'x', message: 'y', code: 'made.up' }
    })

    await expect(devices).rejects.toMatchObject({
      code: ErrorCode.InvalidRpcMessage
    })
  })
})

describe('closing the channel', () => {
  it('rejects pending requests and runs with rpc.disconnected, and every later request', async () => {
    const [serverEnd, clientEnd] = createMemoryTransportPair()
    const client = createEngineClient(clientEnd)
    const peer = rawPeer(serverEnd)

    const devices = client.listDevices()
    const run = installApps(client)
    await peer.settle()
    serverEnd.close()

    await expect(devices).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
    await expect(run.result).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
    await expect(client.listAccounts()).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
  })

  it('times out a request the other side never answers', async () => {
    const [, clientEnd] = createMemoryTransportPair()
    const client = createEngineClient(clientEnd, {
      config: { requestTimeoutMs: 10 }
    })
    await expect(client.listDevices()).rejects.toMatchObject({
      code: ErrorCode.RpcTimeout,
      data: { timeoutMs: 10 }
    })
  })

  it('server: cancels its runs when the UI goes away', async () => {
    const { client, control, clientEnd } = setup()
    const handle = installApps(client)
    await nextPrompt(handle)
    clientEnd.close()

    await expect(handle.result).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
    expect((await control.runs[0]?.handle.result)?.status).toBe('cancelled')
  })

  it('server: close cancels runs and closes the channel', async () => {
    const { client, control, server } = setup()
    const handle = installApps(client)
    await nextPrompt(handle)
    server.close()

    await expect(handle.result).rejects.toMatchObject({
      code: ErrorCode.RpcDisconnected
    })
    expect((await control.runs[0]?.handle.result)?.status).toBe('cancelled')
  })
})
