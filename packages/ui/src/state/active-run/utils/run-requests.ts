import { compact } from '@signet/kernel'
import type { EngineClient, RemoteCommandOptions } from '@signet/rpc'
import type { InstallRun } from '@ui/services/engine/types.ts'
import type {
  RestartPatch,
  RunKind,
  RunRequest
} from '@ui/state/active-run/types.ts'

type Launcher = (
  engine: EngineClient,
  request: never,
  options: RemoteCommandOptions
) => InstallRun

/** The Engine command each kind of run is. Both return the same handle (the install state over the wire). */
export const runLaunchers = {
  sidestore: (
    engine,
    request: Extract<RunRequest, { kind: 'sidestore' }>,
    options
  ) =>
    request.repair
      ? engine.repairSideStore(
          compact({
            udid: request.input.udid,
            accountId: request.input.accountId,
            teamId: request.input.teamId,
            channel: request.input.channel,
            tryAnyway: request.input.tryAnyway,
            ...request.repair
          }),
          options
        )
      : engine.installSideStore(request.input, options),
  // A refresh (some apps only getting new profiles) is its own command; the run looks the same.
  apps: (engine, request: Extract<RunRequest, { kind: 'apps' }>, options) =>
    request.profiles
      ? engine.refreshApps(
          { ...request.input, profiles: [...request.profiles] },
          options
        )
      : engine.installApps(request.input, options)
} satisfies Record<RunKind, Launcher>

export const launchRun = (
  engine: EngineClient,
  request: RunRequest,
  options: RemoteCommandOptions
): InstallRun =>
  (runLaunchers[request.kind] as (...args: Parameters<Launcher>) => InstallRun)(
    engine,
    request as never,
    options
  )

/** The same request started again with another Apple ID or team, or (SideStore only) the other channel. */
export const patchedRequest = (
  request: RunRequest,
  { accountId, teamId, channel, tryAnyway }: RestartPatch
): RunRequest =>
  request.kind === 'sidestore'
    ? {
        ...request,
        input: {
          ...request.input,
          ...compact({ accountId, teamId, channel, tryAnyway })
        }
      }
    : {
        ...request,
        input: {
          ...request.input,
          ...compact({ accountId, teamId, tryAnyway })
        }
      }

/** What the log says about a run that starts: what it installs, never who or where. */
export const runLogFields = (request: RunRequest) =>
  request.kind === 'sidestore'
    ? compact({
        kind: request.kind,
        variant: request.input.variant,
        // The fixes only: SideStore's bundle id carries the team.
        reinstall: request.repair?.reinstall,
        profile: request.repair?.profile,
        pairing: request.repair?.pairing
      })
    : { kind: request.kind, apps: request.apps.length }
