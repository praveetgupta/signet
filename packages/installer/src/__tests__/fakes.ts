import { CERTIFICATE_FILE } from '@installer/sidestore/constants.ts'
// In-memory stand-ins for the contexts the installer orchestrates, at the level of their public interfaces.

import type { ScratchStore } from '@installer/domain/ports/scratch-store.ts'
import type { IpaSigner, SignRequest } from '@installer/domain/ports/types.ts'
import type {
  AppIdPlan,
  AppleAccounts,
  AppleSession,
  CertificateIdentity,
  DeveloperServices,
  DevelopmentCertificate,
  DevicePlatform,
  ProvisionRequest,
  SavedAccount,
  Team,
  TwoFactorChallenge,
  TwoFactorMethod
} from '@signet/apple'
import type { Catalog, ResolvedRelease } from '@signet/catalog'
import type {
  AppFileTarget,
  DeviceCheck,
  DeviceHandle,
  DeviceManager,
  DeviceProfile,
  InstalledApp,
  InstallIpaOptions,
  PairingFileTarget,
  PairingTarget,
  RemotePairingState
} from '@signet/device'
import {
  parseVersion,
  remotePairingTargets,
  supportsRemotePairing
} from '@signet/device'
import {
  bytesFileSource,
  createDict,
  ErrorCode,
  type FileSource,
  readBody,
  type SecretStore,
  SignetError,
  serializeXmlPlist
} from '@signet/kernel'
import type { CodeBundle, IpaInspection } from '@signet/signer'

export const UDID = '00008110-000A1B2C3D4E5F60'
export const ACCOUNT = 'someone@example.com'
export const FREE_TEAM: Team = {
  id: 'TEAM000001',
  name: 'Personal Team',
  isFree: true
}
export const OTHER_TEAM: Team = {
  id: 'TEAM000002',
  name: 'Company',
  isFree: false
}
export const SHA256 = 'a'.repeat(64)

export const memorySecrets = (): SecretStore & {
  readonly values: Map<string, Uint8Array>
} => {
  const values = new Map<string, Uint8Array>()

  return {
    values,
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value)
    },
    delete: async (key) => {
      values.delete(key)
    }
  }
}

export const memoryScratch = (): ScratchStore & {
  readonly keys: Set<string>
} => {
  const keys = new Set<string>()

  return {
    keys,
    put: async (key, stream) => {
      keys.add(key)
      const body = await readBody({ status: 200, headers: {}, body: stream })

      return bytesFileSource(key, body)
    },
    has: async (key) => keys.has(key),
    delete: async (key) => {
      keys.delete(key)
    }
  }
}

// --- device -------------------------------------------------------------------------------------------------

export type FakeDeviceOptions = {
  /** The device answers the iOS 17.4+ remote-pairing service (default: unavailable, as a failed USB-only setup can be). */
  remotePairing?: boolean
  /** What the device says about this computer's saved remote pairing (default: none saved). */
  savedRemotePairing?: RemotePairingState
  /** How the device is reached (default `usb`). */
  connection?: 'usb' | 'network'
  locked?: boolean
  developerMode?: DeviceCheck['developerMode']
  profiles?: DeviceProfile[]
  installed?: Map<string, InstalledApp>
  /** Errors thrown by successive installs (undefined = success). */
  installErrors?: (SignetError | undefined)[]
  /** Errors thrown by successive pairing-file placements (undefined = success). */
  placePairingErrors?: (SignetError | undefined)[]
  pairingTargets?: PairingTarget[]
  /** Files in apps' containers, by `<bundle id>/<path>`. */
  files?: Map<string, Uint8Array>
  productVersion?: string
  deviceClass?: string
  /** `check` never answers, as a silent device's status read can do. */
  silentCheck?: boolean
  /** An Apple TV showing its pairing screen: the code it shows on each try, a new one every time. */
  pairingCodes?: readonly string[]
  /** It takes no more codes after this many wrong ones. */
  pairingBackoffAfter?: number
}

export const profile = (
  uuid: string,
  teamId: string,
  bundleId: string
): DeviceProfile => ({
  uuid,
  name: uuid,
  teamId,
  applicationIdentifier: `${teamId}.${bundleId}`,
  raw: new Uint8Array()
})

/** The host id this computer pairs with, in the fake device's pair record. */
export const HOST_ID = 'HOST-THIS-COMPUTER'

export const installedApp = (bundleId: string, name?: string): InstalledApp =>
  name === undefined
    ? { bundleId, raw: createDict() }
    : { bundleId, name, raw: createDict() }

export const fakeDevices = (options: FakeDeviceOptions = {}) => {
  const installed = options.installed ?? new Map<string, InstalledApp>()
  let profiles = options.profiles ?? []
  const installErrors = [...(options.installErrors ?? [])]
  const placePairingErrors = [...(options.placePairingErrors ?? [])]
  const calls = {
    opened: 0,
    openOptions: [] as unknown[],
    closed: 0,
    installs: [] as FileSource[],
    uninstalled: [] as string[],
    removedProfiles: [] as string[],
    installedProfiles: [] as Uint8Array[],
    placed: [] as PairingFileTarget[][],
    placedOptions: [] as unknown[],
    removedFiles: [] as AppFileTarget[],
    revealed: 0
  }
  const files = options.files ?? new Map<string, Uint8Array>()
  const fileKey = (target: AppFileTarget) => `${target.bundleId}/${target.path}`
  // What placing writes: this computer's pairing files, by its host id / remote identifier.
  const pairingPlist = serializeXmlPlist(createDict([['HostID', HOST_ID]]))
  const remoteIdentifier = 'REMOTE-THIS-COMPUTER'
  const remotePairingPlist = serializeXmlPlist(
    createDict([['identifier', remoteIdentifier]])
  )
  const mergedPairingPlist = serializeXmlPlist(
    createDict([
      ['HostID', HOST_ID],
      ['identifier', remoteIdentifier]
    ])
  )
  let savedRemotePairing: RemotePairingState = options.savedRemotePairing ?? {
    state: 'missing'
  }
  const locationOf = (target: PairingFileTarget): AppFileTarget => ({
    bundleId: target.bundleId,
    path: target.path,
    ...(target.mode ? { mode: target.mode } : {})
  })
  const remoteWriteAllowed = (
    supportsRemote: boolean,
    serviceAnswers: boolean,
    requiresRemote: boolean,
    explicitlyDisabled: boolean,
    hasDirectRemote: boolean
  ): boolean => {
    if (!supportsRemote) return false
    if (!serviceAnswers) {
      if (requiresRemote)
        throw new SignetError(ErrorCode.RemotePairingUnavailable)
      return false
    }
    return !explicitlyDisabled || hasDirectRemote
  }
  const uniqueTargets = (targets: readonly AppFileTarget[]) => [
    ...new Map(targets.map((target) => [fileKey(target), target])).values()
  ]
  const handle = {
    pairRecord: { hostId: HOST_ID },
    device: {
      udid: UDID,
      deviceId: 1,
      connectionType: options.connection ?? ('usb' as const)
    },
    check: async (): Promise<DeviceCheck> => {
      if (options.silentCheck) await new Promise(() => {})

      return {
        info: {
          udid: UDID,
          name: 'Test iPhone',
          productType: 'iPhone1,1',
          productVersion: options.productVersion ?? '18.0',
          buildVersion: '1',
          deviceClass: options.deviceClass ?? 'iPhone'
        },
        locked: options.locked ?? false,
        developerMode: options.developerMode ?? 'on',
        activated: true
      }
    },
    installIpa: async (file: FileSource, install?: InstallIpaOptions) => {
      install?.onProgress?.({ stage: 'uploading', percent: 0, stagePercent: 0 })
      install?.onProgress?.({
        stage: 'uploading',
        percent: 50,
        stagePercent: 100,
        sent: 2,
        total: 2
      })
      const error = installErrors.shift()
      if (error) throw error
      install?.onProgress?.({
        stage: 'installing',
        percent: 75,
        stagePercent: 50,
        status: 'VerifyingApplication'
      })
      install?.onProgress?.({ stage: 'done', percent: 100, stagePercent: 100 })
      calls.installs.push(file)
    },
    uninstall: async (bundleId: string) => {
      calls.uninstalled.push(bundleId)
      installed.delete(bundleId)
    },
    listProfiles: async () => profiles,
    installProfile: async (data: Uint8Array) => {
      calls.installedProfiles.push(data)
    },
    removeProfile: async (uuid: string) => {
      calls.removedProfiles.push(uuid)
      profiles = profiles.filter((candidate) => candidate.uuid !== uuid)
    },
    lookupApps: async (bundleIds: readonly string[]) =>
      new Map(
        [...installed].filter(([bundleId]) => bundleIds.includes(bundleId))
      ),
    pairingTargets: async () => options.pairingTargets ?? [],
    // Mirrors the real formats: separate classic targets can fall back without remote pairing, while remote-only
    // and modern merged targets fail when the device cannot provide the remote pairing they require.
    placePairingFile: async (
      targets: readonly PairingFileTarget[],
      placeOptions?: { remotePairing?: boolean }
    ) => {
      calls.placed.push([...targets])
      calls.placedOptions.push(placeOptions)
      const error = placePairingErrors.shift()
      if (error) throw error
      const classic = targets
        .filter(
          (target) => target.format !== 'remote' && target.format !== 'merged'
        )
        .map(locationOf)
      const directRemote = targets
        .filter((target) => target.format === 'remote')
        .map(locationOf)
      const mergedTargets = targets
        .filter((target) => target.format === 'merged')
        .map(locationOf)
      for (const target of classic) files.set(fileKey(target), pairingPlist)
      const supportsRemote = supportsRemotePairing(
        parseVersion(options.productVersion ?? '18.0')
      )
      const serviceAnswers = options.remotePairing === true
      const explicitlyDisabled = placeOptions?.remotePairing === false
      const canWriteRemote = remoteWriteAllowed(
        supportsRemote,
        serviceAnswers,
        directRemote.length > 0 ||
          (mergedTargets.length > 0 && !explicitlyDisabled),
        explicitlyDisabled,
        directRemote.length > 0
      )
      const remote = canWriteRemote
        ? uniqueTargets([...directRemote, ...remotePairingTargets(classic)])
        : []
      const merged = canWriteRemote ? mergedTargets : []
      if (remote.length > 0) {
        for (const target of remote)
          files.set(fileKey(target), remotePairingPlist)
      }
      if (remote.length > 0 || merged.length > 0)
        savedRemotePairing = { state: 'accepted', identifier: remoteIdentifier }
      for (const target of merged)
        files.set(fileKey(target), mergedPairingPlist)
      if (merged.length === 0)
        for (const target of mergedTargets)
          files.set(fileKey(target), pairingPlist)

      return remote.length > 0 || merged.length > 0
        ? {
            classic,
            remote,
            merged,
            remoteHow: 'created' as const
          }
        : { classic, remote, merged }
    },
    appFileStatus: async (targets: readonly AppFileTarget[]) =>
      targets.map((target) => ({
        target,
        exists: target.path.includes('Legacy') || files.has(fileKey(target))
      })),
    removeAppFile: async (target: AppFileTarget) => {
      calls.removedFiles.push(target)
      files.delete(fileKey(target))
    },
    pairingFileData: async () => pairingPlist,
    session: {
      info: async () => ({ productVersion: options.productVersion ?? '18.0' })
    },
    checkRemotePairing: async () => savedRemotePairing,
    readAppFile: async (target: AppFileTarget) => {
      const data = files.get(fileKey(target))

      if (!data) throw new SignetError(ErrorCode.Unexpected)

      return data
    },
    listApps: async () => [...installed.values()],
    revealDeveloperMode: async () => {
      calls.revealed++
    },
    close: async () => {
      calls.closed++
    }
  }
  let pairingTries = 0
  const manager = {
    listDevices: async () => [
      { udid: UDID, deviceId: 1, connectionType: 'usb' as const }
    ],
    pairByCode: async (
      target: { readonly name: string },
      askPin: () => Promise<string>
    ) => {
      const shown = options.pairingCodes?.[pairingTries]
      pairingTries++
      if (shown === undefined)
        throw new SignetError(ErrorCode.PairingScreenClosed)
      if ((await askPin()) === shown)
        return { udid: 'TV-UDID', name: target.name, model: 'AppleTV14,1' }
      if (pairingTries >= (options.pairingBackoffAfter ?? Infinity))
        throw new SignetError(ErrorCode.PairingBackoff, {
          data: { seconds: 30 }
        })
      throw new SignetError(ErrorCode.PairingCodeWrong)
    },
    open: async (_udid: string, openOptions?: unknown) => {
      calls.opened++
      calls.openOptions.push(openOptions)
      return handle as unknown as DeviceHandle
    }
  } as unknown as DeviceManager

  return { manager, calls, installed, files }
}

// --- apple --------------------------------------------------------------------------------------------------

export const session: AppleSession = {
  appleId: ACCOUNT,
  adsid: 'adsid',
  idmsToken: 'token',
  sessionKey: new Uint8Array(),
  cookie: new Uint8Array(),
  anisetteServer: 'https://anisette.example'
}

export type FakeAppleOptions = {
  teams?: Team[]
  /** What Apple's preflight finds (the setup guide's computer check); all well by default. */
  preflight?: Awaited<ReturnType<AppleAccounts['preflight']>>
  rememberedTeam?: string
  resume?: () => Promise<Awaited<ReturnType<AppleAccounts['resume']>>>
  signIn?: () => Promise<Awaited<ReturnType<AppleAccounts['signIn']>>>
  /** Certificates already on the team, made by other tools. */
  existingCertificates?: DevelopmentCertificate[]
  maxCertificates?: number
  /** App IDs already on the team (identifiers), for refreshing their profiles. */
  appIds?: string[]
  appIdPlan?: Partial<AppIdPlan>
  /** The session saved for the account (default `session`; null = none saved). */
  savedSession?: AppleSession | null
  /** Devices already registered on the team. */
  registeredDevices?: string[]
}

export const certificateFor = (
  serialNumber: string
): DevelopmentCertificate => ({
  serialNumber,
  machineName: 'Signet',
  machineId: `machine-${serialNumber}`,
  content: new Uint8Array([0x30, serialNumber.length])
})

export const twoFactorChallenge = (
  acceptedCode: string,
  { refuseRequests = false } = {}
): TwoFactorChallenge & {
  readonly codes: string[]
  /** Every new code asked for, by method. */
  readonly sent: TwoFactorMethod[]
  readonly submittedWith: TwoFactorMethod[]
} => {
  const codes: string[] = []
  const sent: TwoFactorMethod[] = []
  const submittedWith: TwoFactorMethod[] = []

  return {
    codes,
    sent,
    submittedWith,
    requested: 'trusted_device',
    methods: async () => ({
      trustedDevice: true,
      phones: [{ id: 7, number: '+40 ••• ••• •12' }],
      codeLength: 6,
      legacy: false,
      securityKeysOnly: false
    }),
    requestCode: async (method) => {
      sent.push(method)
      if (refuseRequests)
        throw new SignetError(ErrorCode.RateLimited, { message: 'too many' })
    },
    submitCode: async (method, code) => {
      submittedWith.push(method)
      codes.push(code)
      if (code !== acceptedCode)
        throw new SignetError(ErrorCode.TwoFactorInvalidCode)
      return session
    }
  }
}

export const fakeApple = (options: FakeAppleOptions = {}) => {
  const teams = options.teams ?? [FREE_TEAM]
  let account: SavedAccount = {
    id: ACCOUNT,
    appleId: ACCOUNT,
    health: { bannedOnDevices: [] },
    ...(options.rememberedTeam ? { teamId: options.rememberedTeam } : {})
  }
  const certificates = [...(options.existingCertificates ?? [])]
  const calls = {
    /** Sessions opened (resumed or signed in): any Apple call starts with one. */
    sessions: 0,
    created: [] as string[],
    revoked: [] as string[],
    registered: [] as string[],
    registeredPlatforms: [] as DevicePlatform[],
    provisioned: [] as ProvisionRequest[],
    banned: [] as string[],
    saved: 0,
    savedOptions: [] as unknown[],
    removed: [] as string[],
    /** App IDs deleted (the Developer Portal page). */
    deletedAppIds: [] as string[],
    /** App IDs whose profile was downloaded (a refresh). */
    profiles: [] as string[]
  }
  let serial = 0

  const ensureCertificate: DeveloperServices['ensureCertificate'] = async (
    _team,
    { stored }
  ) => {
    const reused =
      stored &&
      certificates.find(
        (c) => c.serialNumber === stored.certificate.serialNumber
      )
    if (stored && reused)
      return { certificate: reused, privateKey: stored.privateKey }
    if (certificates.length >= (options.maxCertificates ?? 2)) {
      throw new SignetError(ErrorCode.CertificateLimit, {
        data: {
          certificates: certificates.map((c) => ({
            serialNumber: c.serialNumber,
            machineName: 'Other'
          }))
        }
      })
    }
    const certificate = certificateFor(`SERIAL${++serial}`)
    certificates.push(certificate)
    calls.created.push(certificate.serialNumber)
    return {
      certificate,
      privateKey: new Uint8Array([serial])
    } satisfies CertificateIdentity
  }

  const registeredDevices = [...(options.registeredDevices ?? [])]
  const developer = {
    teams: async () => teams,
    devices: async () =>
      [...registeredDevices, ...calls.registered].map((udid) => ({ udid })),
    registerDevice: async (
      _team: Team,
      udid: string,
      _name: string,
      platform: DevicePlatform = 'ios'
    ) => {
      calls.registered.push(udid)
      calls.registeredPlatforms.push(platform)
      return { udid }
    },
    ensureCertificate,
    revokeCertificate: async (_team: Team, serialNumber: string) => {
      calls.revoked.push(serialNumber)
      certificates.splice(
        certificates.findIndex((c) => c.serialNumber === serialNumber),
        1
      )
    },
    certificates: async () => certificates,
    appIds: async () => ({
      appIds: (options.appIds ?? []).map((identifier) => ({
        id: `id-${identifier}`,
        identifier,
        name: identifier,
        features: createDict()
      })),
      quota: { available: 10, max: 10 }
    }),
    deleteAppId: async (_team: Team, appId: { id: string }) => {
      calls.deletedAppIds.push(appId.id)
    },
    appGroups: async (team: Team) => [
      {
        id: 'GROUP1',
        identifier: `group.com.SideStore.SideStore.${team.id}`,
        name: 'SideStore'
      }
    ],
    profile: async (_team: Team, appId: { identifier: string }) => {
      calls.profiles.push(appId.identifier)

      return {
        id: `profile-${appId.identifier}`,
        uuid: `new-${appId.identifier}`,
        name: appId.identifier,
        data: new Uint8Array([7]),
        expiresAt: new Date('2026-11-01T00:00:00Z'),
        appIdId: `id-${appId.identifier}`
      }
    },
    planAppIds: async (
      _team: Team,
      identifiers: readonly string[]
    ): Promise<AppIdPlan> => ({
      reuse: [],
      create: identifiers,
      available: 10,
      enough: true,
      ...options.appIdPlan
    }),
    provisionApp: async (request: ProvisionRequest) => {
      calls.provisioned.push(request)
      request.onProgress?.({ task: 'team', done: 2, total: 2, fraction: 0.5 })
      request.onProgress?.({
        task: 'profiles',
        done: request.bundles.length,
        total: request.bundles.length,
        fraction: 1
      })
      return {
        appIds: new Map(),
        profiles: new Map(
          request.bundles.map((b) => [b.identifier, new Uint8Array([1])])
        ),
        plan: { reuse: [], create: [], available: 10, enough: true }
      }
    }
  } as unknown as DeveloperServices

  const apple = {
    preflight: async () =>
      options.preflight ?? {
        apple: { ok: true },
        clockOk: true,
        clockSkewSeconds: 0,
        anisette: [
          { server: { name: 'Fake', address: 'https://ani.example' }, ok: true }
        ]
      },
    resume: async () => {
      calls.sessions++
      return options.resume
        ? options.resume()
        : { kind: 'signed_in' as const, session }
    },
    signIn: async () => {
      calls.sessions++
      return options.signIn
        ? options.signIn()
        : { kind: 'signed_in' as const, session }
    },
    developer: () => developer,
    markBanned: async (_id: string, udid: string) => {
      calls.banned.push(udid)
    },
    accounts: {
      list: async () => [account],
      session: async () =>
        options.savedSession === null
          ? undefined
          : (options.savedSession ?? session),
      remove: async (id: string) => {
        calls.removed.push(id)
      },
      save: async (_session: unknown, options?: unknown) => {
        calls.saved++
        calls.savedOptions.push(options)
        return account
      },
      update: async (_id: string, patch: { teamId?: string }) => {
        account = { ...account, ...patch }
        return account
      }
    }
  } as unknown as AppleAccounts

  return { apple, calls, account: () => account, certificates }
}

// --- catalog ------------------------------------------------------------------------------------------------

export const ipaFile = (name: string): FileSource =>
  bytesFileSource(name, new Uint8Array([0x50, 0x4b]))

export const fakeCatalog = () => {
  const calls = {
    downloads: 0,
    resolved: [] as string[],
    resolveSignals: [] as (AbortSignal | undefined)[],
    downloadOptions: [] as unknown[],
    manifestSignals: [] as (AbortSignal | undefined)[],
    appSignals: [] as (AbortSignal | undefined)[],
    recommendedSignals: [] as (AbortSignal | undefined)[],
    sourceSignals: {
      list: [] as (AbortSignal | undefined)[],
      apps: [] as (AbortSignal | undefined)[],
      check: [] as (AbortSignal | undefined)[],
      add: [] as (AbortSignal | undefined)[],
      refresh: [] as (AbortSignal | undefined)[]
    }
  }
  const sourceInfo = {
    id: 'https://example.com/apps.json',
    kind: 'altstore' as const,
    url: 'https://example.com/apps.json',
    builtin: false,
    enabled: true,
    name: 'Example',
    appCount: 0,
    skipped: 0
  }
  const catalog = {
    manifest: async (signal?: AbortSignal) => {
      calls.manifestSignals.push(signal)
      return { version: 1, apps: [] }
    },
    app: async (appId: string, signal?: AbortSignal) => {
      calls.appSignals.push(signal)
      const bundleIds: Record<string, string> = {
        sidestore: 'com.SideStore.SideStore',
        'altstore-classic': 'com.rileytestut.AltStore',
        'livecontainer-sidestore': 'com.kdt.livecontainer',
        livecontainer: 'com.kdt.livecontainer',
        ppsspp: 'org.ppsspp.ppsspp',
        playport: 'dev.playport.app',
        stikdebug: 'com.stik.stikdebug',
        feather: 'thewonderofyou.Feather',
        reynard: 'com.minh-ton.Reynard',
        linuxrunner: 'dev.linuxrunner.app'
      }

      return {
        id: appId,
        name: appId,
        bundleId: bundleIds[appId] ?? 'com.example.app',
        kind: 'app',
        ...(appId === 'code' || appId === 'reynard'
          ? { extensionsRequired: true }
          : {}),
        ...(appId === 'reynard' ? { increasedMemoryLimit: true } : {}),
        channels: {
          stable: { github: { repo: 'example/app', asset: 'App.ipa' } }
        }
      }
    },
    sources: {
      list: async (signal?: AbortSignal) => {
        calls.sourceSignals.list.push(signal)
        return [sourceInfo]
      },
      apps: async (signal?: AbortSignal) => {
        calls.sourceSignals.apps.push(signal)
        return []
      },
      check: async (url: string, signal?: AbortSignal) => {
        calls.sourceSignals.check.push(signal)
        return {
          url,
          content: { name: 'Example', apps: [], skipped: 0 }
        }
      },
      add: async (url: string, signal?: AbortSignal) => {
        calls.sourceSignals.add.push(signal)
        return { ...sourceInfo, id: url, url }
      },
      remove: async () => {},
      setEnabled: async () => {},
      refresh: async (_id?: string, signal?: AbortSignal) => {
        calls.sourceSignals.refresh.push(signal)
        return [sourceInfo]
      }
    },
    recommendedChannel: async (
      _appId: string,
      _iosVersion?: string,
      signal?: AbortSignal
    ) => {
      calls.recommendedSignals.push(signal)
      return 'stable' as const
    },
    resolve: async (
      appId: string,
      channel: 'stable' | 'nightly',
      signal?: AbortSignal
    ): Promise<ResolvedRelease> => {
      calls.resolved.push(`${appId}:${channel}`)
      calls.resolveSignals.push(signal)
      return {
        appId,
        channel,
        version: '1.0',
        url: 'https://example.com/a.ipa',
        fileName: `${appId}.ipa`,
        sha256: SHA256,
        from: 'primary'
      }
    },
    download: async (release: ResolvedRelease, options?: unknown) => {
      calls.downloads++
      calls.downloadOptions.push(options)
      return {
        file: ipaFile(release.fileName),
        sha256: release.sha256,
        cached: false
      }
    }
  } as unknown as Catalog

  return { catalog, calls }
}

// --- signer -------------------------------------------------------------------------------------------------

const emptyCapabilities = {
  usageDescriptions: [],
  backgroundModes: [],
  requiredDeviceCapabilities: [],
  bonjourServices: [],
  externalAccessoryProtocols: [],
  applicationQuerySchemes: [],
  urlSchemes: [],
  transportSecurity: {
    allowsArbitraryLoads: false,
    allowsArbitraryLoadsForMedia: false,
    allowsArbitraryLoadsInWebContent: false,
    allowsLocalNetworking: false,
    exceptionDomains: [],
    insecureExceptionDomains: []
  },
  entitlementKeys: [],
  activeEntitlementKeys: [],
  fileSharingEnabled: false,
  openingDocumentsInPlace: false,
  nestedPrivacyManifests: []
} as const

const MAIN_IDS: Readonly<Record<string, string>> = {
  'sidestore.ipa': 'com.SideStore.SideStore',
  'livecontainer-sidestore.ipa': 'com.kdt.livecontainer',
  'ppsspp.ipa': 'org.ppsspp.ppsspp',
  'playport.ipa': 'dev.playport.app',
  'stikdebug.ipa': 'com.stik.stikdebug',
  'feather.ipa': 'thewonderofyou.Feather',
  'reynard.ipa': 'com.minh-ton.Reynard',
  'linuxrunner.ipa': 'dev.linuxrunner.app'
}

export const inspectionFor = (
  identifier: string,
  name = 'App'
): IpaInspection => ({
  app: {
    path: `Payload/${name}.app`,
    identifier,
    name,
    deviceFamilies: [1],
    architectures: ['arm64']
  },
  nested: [],
  appGroups: [],
  keychainAccessGroups: [],
  altAppGroups: [],
  capabilities: emptyCapabilities
})

const bundle = (
  path: string,
  identifier: string,
  kind: CodeBundle['kind']
): CodeBundle => ({
  path,
  kind,
  identifier,
  infoPlist: createDict(),
  executable: `${path}/Exec`,
  depth: path === '' ? 0 : 1
})

/** The bundles an IPA with main app `identifier` holds (LiveContainer carries the SideStore framework). */
export const bundlesFor = (identifier: string): CodeBundle[] =>
  identifier === 'com.kdt.livecontainer'
    ? [
        bundle(
          'Frameworks/SideStoreApp.framework',
          'com.SideStore.SideStore',
          'framework'
        ),
        bundle('', identifier, 'app')
      ]
    : [bundle('', identifier, 'app')]

export const fakeSigner = (
  identifiers: Readonly<Record<string, string>> = {}
) => {
  const idOf = (file: FileSource) =>
    identifiers[file.name] ?? MAIN_IDS[file.name] ?? 'com.example.app'
  const calls = { inspected: 0, bundles: 0, signed: [] as SignRequest[] }
  const signer: IpaSigner = {
    inspect: async (file) => {
      calls.inspected++
      return inspectionFor(idOf(file))
    },
    bundles: async (file) => {
      calls.bundles++
      return bundlesFor(idOf(file))
    },
    sign: async (file, request) => {
      calls.signed.push(request)
      request.onProgress?.(1)
      return bytesFileSource(file.name, new Uint8Array([1, 2, 3])).stream()
    }
  }

  return { signer, calls, idOf }
}

/** Whether a sign request gives SideStore the certificate (every request also carries Signet's mark). */
export const sharesCertificate = (request: SignRequest | undefined): boolean =>
  (request?.additions?.(bundlesFor('com.SideStore.SideStore')) ?? []).some(
    (addition) => addition.files?.has(CERTIFICATE_FILE) ?? false
  )
