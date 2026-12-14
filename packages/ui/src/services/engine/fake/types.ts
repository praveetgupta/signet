import type { ErrorCode } from '@signet/kernel'
import type {
  CommandOptions,
  DeviceWatchEvent,
  Engine,
  PromptRequest,
  StepDetail as StepReport
} from '@signet/rpc'
import type { fakeScenarioIds } from '@ui/services/engine/fake/fake-scenarios.ts'
import type {
  Account,
  Device,
  DeviceCheck,
  SideStoreHealth
} from '@ui/services/engine/types.ts'

export type FakeDeviceState = {
  readonly check: DeviceCheck
  trusted: boolean
  /** Status reads left before the user "unlocks" it. */
  locksFor: number
}

export type FakeDeviceStates = {
  status: (udid: string) => Promise<DeviceCheck>
  pair: (udid: string) => Promise<DeviceCheck>
  /** A device paired by code from now on, answering with `check`; untrusted: it refuses its pairing. */
  add: (check: DeviceCheck, trusted?: boolean) => void
}

export type DeviceFeedListener = (event: DeviceWatchEvent) => void

/** The fake Engine's Apple TVs and Vision Pros: their search, pairing by code, the paired list and Forget. */
export type FakeCodePairing = Pick<
  Engine,
  | 'watchPairableDevices'
  | 'pairByCode'
  | 'codePairedDevices'
  | 'forgetCodePaired'
>

export type FakeCodePairingOptions = {
  readonly scenario: FakeScenarioId
  readonly delayMs: number
  readonly devices: FakeDeviceFeed
  readonly states: FakeDeviceStates
}

export type FakeDeviceFeed = {
  list: () => Device[]
  watch: (listener: DeviceFeedListener, signal?: AbortSignal) => () => void
  plugIn: (device: Device) => void
  unplug: (udid: string) => void
}

export type FakeEngineOptions = {
  readonly scenario?: FakeScenarioId
  /** Connected devices; tests keep it to plug devices in and out. */
  readonly devices?: FakeDeviceFeed
  /** Pause between run events, so a run can be watched; 0 in tests. */
  readonly delayMs?: number
  /** How long Apple takes to answer a sign-in request, so the dev host shows the waiting states. */
  readonly appleDelayMs?: number
  /** Replaces that wait (tests hold Apple's answer until they release it). */
  readonly appleAnswer?: () => Promise<void>
  /** Keep the run steps and events but omit their detailed inner progress work (orchestration tests only). */
  readonly condensedRuns?: boolean
}

export type TeamQuery = { readonly accountId: string; readonly teamId?: string }

export type FakeSignInState = {
  readonly appleId: string
  readonly account?: Account
}

export type FakeInstallState = {
  readonly udid: string
  readonly accountId: string
  readonly teamId?: string
  readonly isFreeTeam?: boolean
}

export type StepBody = (
  state: FakeInstallState,
  context: ScriptedStepContext
) => Promise<Partial<FakeInstallState> | undefined>

export type FakeScenarioId = (typeof fakeScenarioIds)[number]

export type FakeFailure = {
  readonly stepId: string
  readonly code: ErrorCode
}

export type ScriptedStepContext = {
  readonly signal: AbortSignal
  /** Reports progress within the step, then waits one tick. */
  progress(
    fraction: number,
    detail?: Readonly<Record<string, unknown>>
  ): Promise<void>
  prompt<T>(request: PromptRequest): Promise<T>
  /** Reports what the step did, as the Engine's steps do. */
  detail(report: StepReport): void
  /** Reports an automatic retry, then waits its delay. */
  retrying(attempt: number, delayMs: number, code: string): Promise<void>
}

export type ScriptedStep<S> = {
  readonly stepId: string
  readonly labelKey: string
  readonly weight?: number
  readonly skip?: (state: S) => boolean
  run(state: S, context: ScriptedStepContext): Promise<Partial<S> | undefined>
}

export type ScriptedRun<S> = {
  readonly pipelineId: string
  readonly steps: readonly ScriptedStep<S>[]
  readonly initial: S
  readonly options?: CommandOptions<S> | undefined
  /** Pause between events; 0 in tests. */
  readonly delayMs: number
}

export type PendingPrompt = {
  readonly request: PromptRequest
  readonly resolve: (answer: unknown) => void
  readonly reject: (error: unknown) => void
}

/** An app the fake Engine installs from the Preload page. */
export type FakeApp = {
  readonly name: string
  readonly version: string
  /** Release tag/version when it differs from the bundle version inside the IPA. */
  readonly releaseVersion?: string | undefined
  readonly extensions: number
  readonly isCatalog: boolean
  /** Release download size shown in catalog details; ordinary fake apps use a compact default. */
  readonly size?: number | undefined
  /** A direct link: downloaded in the run like the real Engine. */
  readonly isDirect?: boolean | undefined
  /** An app already on the device: its kept certificate trust is reused without asking again. */
  readonly isInstalled?: boolean | undefined
  /** Whether its download carried a SHA-256 (catalog apps leave this undefined: always verified). */
  readonly checksumVerified?: boolean | undefined
  /** Catalog review fact: stripping optional extensions would break core functionality. */
  readonly extensionsRequired?: boolean | undefined
  /** On the device already, in this version. */
  readonly installedVersion?: string | undefined
  /** The device's iOS is too old for it. */
  readonly needsIos?: string | undefined
  /** Pairing format Signet places after install: separate files, remote-only, or one merged classic+remote file. */
  readonly pairing?: 'separate' | 'remote' | 'merged' | undefined
}

/** An app source as the fake Engine gets it: a catalog app, a direct link, or a file the rpc server opened. */
export type FakeAppSource =
  | {
      readonly kind: 'catalog'
      readonly appId: string
      readonly channel?: 'stable' | 'nightly' | undefined
      readonly customize?: {
        readonly displayName?: string | undefined
        readonly bundleId?: string | undefined
        readonly stripExtensions?: boolean | undefined
      }
    }
  | {
      readonly kind: 'url'
      readonly url: string
      readonly sha256?: string | undefined
      readonly customize?: {
        readonly displayName?: string | undefined
        readonly bundleId?: string | undefined
        readonly stripExtensions?: boolean | undefined
      }
    }
  | {
      readonly kind: 'file'
      readonly file: { readonly name: string }
      readonly customize?: {
        readonly displayName?: string | undefined
        readonly bundleId?: string | undefined
        readonly stripExtensions?: boolean | undefined
      }
    }
  | { readonly kind: 'installed'; readonly file: { readonly name: string } }

/** An app source as an Engine command gets it (the rpc server already resolved it). */
export type FakeRunSource = Parameters<Engine['installApps']>[0]['apps'][number]

/** An installed app as the fake Engine lists it. */
export type FakeInstalledApp = Awaited<
  ReturnType<Engine['installedApps']>
>[number]

/** An app source as the fake Engine lists it. */
export type FakeSourceInfo = Awaited<ReturnType<Engine['listSources']>>[number]

/** An app in one of the fake Engine's app sources. */
export type FakeSourceApp = Awaited<
  ReturnType<Engine['sourceApps']>
>[number]['apps'][number]

/** A source the fake Engine keeps: where it is, whether it's on, and its apps. */
export type FakeSource = {
  readonly id: string
  readonly url: string
  readonly builtin: boolean
  readonly enabled: boolean
  readonly name: string
  readonly apps: readonly FakeSourceApp[]
  readonly skipped: number
}

/** What a fake repair run fixes. */
export type FakeRepairFixes = {
  readonly reinstall: boolean
  readonly profile: boolean
  readonly pairing: boolean
}

/** The fake SideStore's problems (besides its expiry, read from the fake installed apps). */
export type FakeSideStoreState = {
  /** Expired this many days ago; none: as the installed app says. */
  readonly expiredDays?: number
  readonly signing: SideStoreHealth['signing']
  readonly ownCertificate: SideStoreHealth['ownCertificate']
  readonly pairing: SideStoreHealth['pairing']
  readonly remotePairing: SideStoreHealth['remotePairing']
  readonly version: string
  readonly signedBy: SideStoreHealth['signedBy']
}
