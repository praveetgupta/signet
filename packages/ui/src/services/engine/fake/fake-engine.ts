// A stand-in Engine for the browser dev host and the UI's tests: scripted devices and accounts, and runs that play
// a scenario (see fake-scenarios.ts). It is served over the rpc memory transport, so the UI talks to it exactly
// as it talks to the real Engine over the Electron MessagePort.
import { ErrorCode, SignetError } from '@signet/kernel'
import {
  type CommandOptions,
  classify,
  type Engine,
  type InstallPlan,
  PromptKind,
  type RunHandle,
  StepLabel
} from '@signet/rpc'
import { createFakeAnisette } from '@ui/services/engine/fake/fake-anisette.ts'
import { fakeAppFor, fakePlanFor } from '@ui/services/engine/fake/fake-apps.ts'
import { fakeAppsSteps } from '@ui/services/engine/fake/fake-apps-steps.ts'
import { createFakeCodePairing } from '@ui/services/engine/fake/fake-code-pairing.ts'
import {
  fakeCatalogApps,
  fakeIphoneCheck,
  fakePairingApps,
  showcaseDevices
} from '@ui/services/engine/fake/fake-data.ts'
import { createFakeDeviceStates } from '@ui/services/engine/fake/fake-device-states.ts'
import { createFakeDeviceFeed } from '@ui/services/engine/fake/fake-devices.ts'
import { fakeAppIcon } from '@ui/services/engine/fake/fake-icon.ts'
import { fakeInstallSteps } from '@ui/services/engine/fake/fake-install-steps.ts'
import { createFakeInstalled } from '@ui/services/engine/fake/fake-installed.ts'
import { createFakePairing } from '@ui/services/engine/fake/fake-pairing.ts'
import { createFakePortal } from '@ui/services/engine/fake/fake-portal.ts'
import { fakeReleaseSha256 } from '@ui/services/engine/fake/fake-release-sha.ts'
import { createFakeSideStore } from '@ui/services/engine/fake/fake-sidestore.ts'
import { createFakeSources } from '@ui/services/engine/fake/fake-sources.ts'
import {
  askPassword,
  completeTwoFactor
} from '@ui/services/engine/fake/fake-two-factor.ts'
import {
  createFakeWorld,
  type FakeWorld,
  forgetAccount,
  requireSession,
  teamsFor
} from '@ui/services/engine/fake/fake-world.ts'
import { startScriptedRun } from '@ui/services/engine/fake/scripted-run.ts'
import type {
  FakeAppSource,
  FakeEngineOptions,
  FakeInstallState,
  FakeRunSource,
  FakeSignInState,
  TeamQuery
} from '@ui/services/engine/fake/types.ts'
import type { Account } from '@ui/services/engine/types.ts'

/** Pause between run events in the browser dev host. */
export const DEFAULT_DELAY_MS = 120
const DEFAULT_APPLE_DELAY_MS = 600

const sleep = (ms: number, signal: AbortSignal | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true }
    )
  })

/** Plays a large inspection download in the browser host, so Preload's byte progress can be seen and tested. */
const playPlanDownload = async (
  kind: FakeAppSource['kind'],
  delayMs: number,
  options: Parameters<Engine['planInstall']>[1]
): Promise<void> => {
  if (kind !== 'url' && kind !== 'catalog') return
  const total = 24_000_000
  for (const received of [6_000_000, 12_000_000, 18_000_000, total]) {
    const complete = received === total
    options?.onProgress?.(
      complete ? { received, total, complete } : { received, total }
    )
    if (!complete) await sleep(delayMs * 4, options?.signal)
  }
}

const teamOf = (world: FakeWorld, { accountId, teamId }: TeamQuery) => {
  requireSession(world, accountId)
  const teams = teamsFor(world, accountId)
  const team = teams.find((candidate) => candidate.id === teamId) ?? teams[0]
  if (!team)
    throw new SignetError(ErrorCode.TeamRequired, { data: { accountId } })
  return team
}

const installRun = (
  world: FakeWorld,
  input: { readonly udid: string; readonly accountId: string },
  options: CommandOptions<FakeInstallState> | undefined
) =>
  startScriptedRun<FakeInstallState>({
    pipelineId: 'installSideStore',
    steps: fakeInstallSteps(world),
    initial: { udid: input.udid, accountId: input.accountId },
    options,
    delayMs: world.delayMs
  })

/** The Preload page's apps, in order, as the fake knows them (and for a refresh, the apps getting new profiles). */
const appsRun = (
  world: FakeWorld,
  input: {
    readonly udid: string
    readonly accountId: string
    readonly apps: readonly unknown[]
    readonly profiles?: readonly string[]
    readonly save?: {
      readonly folder: string
      readonly apps: readonly number[]
    }
  },
  options: CommandOptions<FakeInstallState> | undefined
) =>
  startScriptedRun<FakeInstallState>({
    pipelineId: input.profiles ? 'refreshApps' : 'installApps',
    steps: fakeAppsSteps(
      world,
      input.apps.map((source) => fakeAppFor(source as FakeAppSource)),
      input.profiles?.length,
      input.save
    ),
    initial: { udid: input.udid, accountId: input.accountId },
    options,
    delayMs: world.delayMs
  })

const saveAccount = (world: FakeWorld, appleId: string): Account => {
  const account = world.accounts.find((saved) => saved.id === appleId) ?? {
    id: appleId,
    appleId,
    health: { bannedOnDevices: [] }
  }
  world.accounts = [
    ...world.accounts.filter((saved) => saved.id !== appleId),
    account
  ]
  world.signedIn.add(appleId)
  return account
}

const signInRun = (
  world: FakeWorld,
  {
    appleId,
    accountId,
    rememberPassword
  }: { appleId: string; accountId?: string; rememberPassword?: boolean },
  options: CommandOptions<FakeSignInState> | undefined
) =>
  startScriptedRun<FakeSignInState>({
    pipelineId: 'signIn',
    steps: [
      {
        stepId: 'sign-in',
        labelKey: StepLabel.signIn,
        run: async (_state, context) => {
          // Signing a saved account in again uses its saved password; only the code is asked.
          const saved =
            accountId !== undefined &&
            (world.savedPasswords.has(accountId) ||
              world.codeNeeded.has(accountId))
          const password = saved ? 'saved' : await askPassword(context, appleId)
          // Apple checks the password.
          await world.appleAnswer()
          if (password.length === 0 || world.scenario === 'wrong-password')
            throw new SignetError(ErrorCode.InvalidCredentials)
          // Apple skips the second factor for a computer it already knows.
          if (world.scenario !== 'sign-in-no-2fa')
            await completeTwoFactor(context, world.appleAnswer)
          if (rememberPassword || saved) world.savedPasswords.add(appleId)
          world.codeNeeded.delete(appleId)
          return { account: saveAccount(world, appleId) }
        }
      }
    ],
    initial: { appleId },
    options,
    delayMs: world.delayMs
  })

const pairingRun = (world: FakeWorld) =>
  startScriptedRun<{ readonly placed?: readonly string[] }>({
    pipelineId: 'placePairing',
    steps: [
      {
        stepId: 'targets',
        labelKey: StepLabel.pairingTargets,
        run: async (_state, context) => ({
          placed: await context.prompt<readonly string[]>({
            kind: PromptKind.ChoosePairingApps,
            data: { apps: fakePairingApps }
          })
        })
      },
      {
        stepId: 'place',
        labelKey: StepLabel.placePairing,
        run: async () => undefined
      }
    ],
    initial: {},
    delayMs: world.delayMs
  })

/** The fake's run states are its own; the server only forwards them, so the Engine's types are asserted here. */
const asRun = <S>(handle: RunHandle<unknown>) => handle as RunHandle<S>

export const createFakeEngine = ({
  scenario = 'happy',
  delayMs = DEFAULT_DELAY_MS,
  appleDelayMs = DEFAULT_APPLE_DELAY_MS,
  appleAnswer = () =>
    new Promise<void>((resolve) => setTimeout(resolve, appleDelayMs)),
  condensedRuns = false,
  devices = createFakeDeviceFeed(
    scenario === 'hot-plug',
    scenario === 'devices' ? showcaseDevices : undefined,
    scenario === 'local-network-denied'
  )
}: FakeEngineOptions = {}): Engine => {
  const world = createFakeWorld(scenario, delayMs, appleAnswer, condensedRuns)
  const deviceStates = createFakeDeviceStates(scenario)
  const { refreshed, updated, reinstalled, ...installed } = createFakeInstalled(
    scenario,
    world.appleAnswer,
    (accountId) => world.signedIn.delete(accountId)
  )
  const sideStore = createFakeSideStore(world, () =>
    installed.installedApps({ udid: '', teamIds: ['any'] })
  )

  // What a finished run did to the installed apps: refreshed ones get 7 more days, updated ones their version.
  const applied = <H extends RunHandle<unknown>>(
    handle: H,
    input: {
      readonly apps: readonly FakeRunSource[]
      readonly profiles?: readonly string[]
    }
  ): H => {
    void handle.result.then((result) => {
      if (result.status !== 'completed') return
      refreshed([
        ...(input.profiles ?? []),
        ...input.apps.flatMap((app) =>
          app.kind === 'installed' ? [app.record.bundleId] : []
        )
      ])
      reinstalled(
        input.apps.flatMap((app) => (app.kind === 'catalog' ? [app] : []))
      )
      updated(
        input.apps.flatMap((app) => (app.kind === 'url' ? [app.url] : []))
      )
    })

    return handle
  }

  return {
    listDevices: async () => devices.list(),
    // The setup guide's computer check: scenario "computer-not-ready" plays a missing device service and a wrong clock.
    systemCheck: async () =>
      world.scenario === 'computer-not-ready'
        ? {
            deviceService: 'missing',
            apple: true,
            clockOk: false,
            clockSkewSeconds: 240,
            anisette: { server: 'SideStore', tried: 3 }
          }
        : {
            deviceService: 'ok',
            apple: true,
            clockOk: true,
            clockSkewSeconds: 0,
            anisette: { server: 'SideStore', tried: 3 }
          },
    watchDevices: (listener, options) =>
      devices.watch(listener, options?.signal),
    deviceStatus: deviceStates.status,
    // LocalDevVPN is on the fake iPhone, so its checklist is all set; `checklist-todo` leaves it to install.
    deviceApps: async () => ({ localDevVpn: scenario !== 'checklist-todo' }),
    revealDeveloperMode: async () => undefined,
    pairDevice: deviceStates.pair,
    ...installed,
    ...createFakeSources(
      scenario,
      () => new Promise<void>((resolve) => setTimeout(resolve, delayMs))
    ),
    ...createFakeAnisette(
      () => new Promise<void>((resolve) => setTimeout(resolve, delayMs))
    ),
    ...createFakePortal(
      (query) => teamOf(world, query),
      () => new Promise<void>((resolve) => setTimeout(resolve, delayMs))
    ),
    ...createFakePairing(
      () => new Promise<void>((resolve) => setTimeout(resolve, delayMs))
    ),
    ...createFakeCodePairing({
      scenario,
      delayMs,
      devices,
      states: deviceStates
    }),
    listAccounts: async () => world.accounts,
    canSaveAccounts: async () => world.scenario !== 'no-keychain',
    signOut: async (accountId) => forgetAccount(world, accountId),
    listTeams: async (accountId) => {
      requireSession(world, accountId)
      return teamsFor(world, accountId)
    },
    catalogApps: async () => fakeCatalogApps,
    appIcon: fakeAppIcon,
    // Each channel the app has, as the release host would answer: a version, the .ipa link, its size and date.
    catalogReleases: async (appId, onlyChannel) => {
      const app = fakeCatalogApps.find((candidate) => candidate.id === appId)

      return (['stable', 'nightly'] as const)
        .filter((channel) => app?.channels[channel])
        .filter(
          (channel) => onlyChannel === undefined || channel === onlyChannel
        )
        .map((channel) => {
          const location = app?.channels[channel]
          const direct = location && 'url' in location ? location : undefined
          const asset =
            location && 'github' in location ? location.github.asset : undefined
          const extension = asset?.toLowerCase().endsWith('.zip')
            ? 'zip'
            : 'ipa'

          return {
            channel,
            version:
              channel === 'stable' || !app?.channels.stable
                ? (fakeAppFor({ kind: 'catalog', appId }).releaseVersion ??
                  fakeAppFor({ kind: 'catalog', appId }).version)
                : 'nightly-20261018',
            downloadUrl:
              direct?.url ??
              `https://example.com/${appId}/${channel}/${appId}.${extension}`,
            sha256: direct?.sha256 ?? fakeReleaseSha256(appId, channel),
            size:
              direct?.size ??
              fakeAppFor({ kind: 'catalog', appId }).size ??
              24_000_000,
            ...(direct ? {} : { publishedAt: new Date('2026-10-12T10:00:00Z') })
          }
        })
    },
    recommendedChannel: async (appId) =>
      appId === 'livecontainer-sidestore' ? 'nightly' : 'stable',
    planInstall: async (input, options) => {
      const team = teamOf(world, input)

      const source = input.source as FakeAppSource
      if (scenario === 'plan-download')
        await playPlanDownload(source.kind, world.delayMs, options)
      const app = fakeAppFor(source)
      const planned =
        scenario === 'sidestore-unsupported' &&
        source.kind === 'catalog' &&
        (source.appId === 'sidestore' ||
          source.appId === 'livecontainer-sidestore')
          ? { ...app, needsIos: '27.0' }
          : app

      return fakePlanFor(
        planned,
        team,
        fakeIphoneCheck.info.productVersion,
        source.kind === 'installed' ? undefined : source.customize
      ) as unknown as InstallPlan
    },
    installSideStore: (input, options) =>
      asRun(installRun(world, input, options as never)),
    installApps: (input, options) =>
      asRun(applied(appsRun(world, input, options as never), input)),
    refreshApps: (input, options) =>
      asRun(applied(appsRun(world, input, options as never), input)),
    checkSideStore: sideStore.check,
    repairSideStore: (input, options) => {
      const handle = startScriptedRun<FakeInstallState>({
        pipelineId: 'repairSideStore',
        steps: sideStore.steps(world, input),
        initial: { udid: input.udid, accountId: input.accountId },
        options: options as never,
        delayMs: world.delayMs
      })

      void handle.result.then((result) => {
        if (result.status !== 'completed') return
        sideStore.repaired(input)
        refreshed([input.bundleId])
      })

      return asRun(handle)
    },
    placePairing: () => asRun(pairingRun(world)),
    signIn: (input, options) =>
      asRun(signInRun(world, input, options as never)),
    classify
  }
}
