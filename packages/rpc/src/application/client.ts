// The UI's side of the channel: an EngineClient that mirrors the Engine. Queries are requests; a command starts a
// run under an id the client picks, so the handle exists (and collects events) before the server acknowledges it.

import type { z } from 'zod'

import { createRequestTable } from '@rpc/application/client/requests.ts'
import { createClientRun } from '@rpc/application/client/run.ts'
import type { ClientRun } from '@rpc/application/client/types.ts'
import type {
  EngineClientOptions,
  MessageHandlers
} from '@rpc/application/types.ts'
import { DEFAULT_RPC_CONFIG } from '@rpc/domain/config.ts'
import { disconnected, invalidMessage } from '@rpc/domain/errors.ts'
import type { Transport } from '@rpc/domain/ports/transport.ts'
import { referencedId } from '@rpc/domain/protocol/common.ts'
import { messageSchema } from '@rpc/domain/protocol/messages.ts'
import type {
  CommandCallInput,
  Message,
  QueryCallInput,
  SubscriptionTopic,
  WireSubscriptionEvent
} from '@rpc/domain/protocol/types.ts'
import type {
  ChosenFolder,
  ChosenIpa,
  DownloadCacheStats,
  EngineClient,
  EngineLogs,
  RemoteCommandOptions,
  RemoteRunHandle
} from '@rpc/domain/types.ts'
import {
  classify,
  type DeviceWatchEvent,
  type InstallPlan,
  type PairableWatchEvent,
  type PlanInstallProgress
} from '@signet/installer'
import {
  compact,
  type LogEntry,
  type LogLevel,
  type LogPage,
  SignetError,
  silentLogger,
  toSignetError
} from '@signet/kernel'

/** Aborting the signal cancels the run, like the Engine's `CommandOptions.signal`. */
const cancelOnAbort = (
  signal: AbortSignal | undefined,
  cancel: () => void
): void => {
  if (signal?.aborted) {
    cancel()
    return
  }
  signal?.addEventListener('abort', cancel, { once: true })
}

export const createEngineClient = (
  transport: Transport,
  options: EngineClientOptions = {}
): EngineClient => {
  const config = { ...DEFAULT_RPC_CONFIG, ...options.config }
  const logger = (options.logger ?? silentLogger).child({ scope: 'rpc' })
  const requests = createRequestTable(transport, config.requestTimeoutMs)
  const runs = new Map<string, ClientRun<unknown>>()
  const subscriptions = new Map<
    string,
    (event: WireSubscriptionEvent) => void
  >()
  const queryProgress = new Map<
    string,
    (progress: PlanInstallProgress) => void
  >()

  /** Query results are trusted to have the Engine's types: the envelope is validated, the payload is the Engine's. */
  const query = <T>(
    call: QueryCallInput,
    signal?: AbortSignal,
    progressId?: string
  ): Promise<T> =>
    requests.send(
      compact({ type: 'query' as const, call, progressId }),
      signal
    ) as Promise<T>

  const start = <S>(
    call: CommandCallInput,
    options: RemoteCommandOptions = {}
  ): RemoteRunHandle<S> => {
    const runId = crypto.randomUUID()
    const run = createClientRun<S>({ runId, request: requests.send, logger })
    runs.set(runId, run as ClientRun<unknown>)
    requests
      .send(
        compact({
          type: 'start' as const,
          runId,
          call,
          resume: options.resume?.id
        })
      )
      .then(
        () => run.acknowledgeStart(),
        (error) => {
          runs.delete(runId)
          run.fail(error)
        }
      )
    cancelOnAbort(options.signal, run.handle.cancel)
    return run.handle
  }

  /** A live feed: events go to `onEvent` until the returned function is called or the channel closes. */
  const subscribe = (
    topic: SubscriptionTopic,
    onEvent: (event: WireSubscriptionEvent) => void
  ): (() => void) => {
    const subscriptionId = crypto.randomUUID()
    const failed = (type: string) => (error: unknown) =>
      logger.debug('RPC subscription request failed', {
        subscriptionId,
        type,
        code: toSignetError(error).code
      })
    subscriptions.set(subscriptionId, onEvent)
    requests
      .send({ type: 'subscribe', subscriptionId, topic })
      .catch(failed('subscribe'))
    return () => {
      if (!subscriptions.delete(subscriptionId)) return
      requests
        .send({ type: 'unsubscribe', subscriptionId })
        .catch(failed('unsubscribe'))
    }
  }

  const watchDevices = (
    listener: (event: DeviceWatchEvent) => void
  ): (() => void) =>
    subscribe('devices', (event) => {
      if (event.type !== 'log') listener(compact(event) as DeviceWatchEvent)
    })

  const watchPairableDevices = (
    listener: (event: PairableWatchEvent) => void
  ): (() => void) =>
    subscribe('pairable', (event) => {
      if (event.type === 'pairable')
        listener(compact(event.event) as PairableWatchEvent)
    })

  /** Nothing here logs: the viewer's own traffic would otherwise fill the log it reads. */
  const logs: EngineLogs = {
    page: (query = {}) =>
      requests.send({ type: 'logs', query }) as Promise<LogPage>,
    watch: (listener) =>
      subscribe('logs', (event) => {
        if (event.type === 'log') listener(compact(event.entry) as LogEntry)
      }),
    level: () => requests.send({ type: 'log-level' }) as Promise<LogLevel>,
    setLevel: async (level) => {
      await requests.send({ type: 'log-level', level })
    },
    write: (record) => {
      requests.send({ type: 'log', record: compact(record) }).catch(() => {})
    }
  }

  const endRun = (runId: string): ClientRun<unknown> | undefined => {
    const run = runs.get(runId)
    runs.delete(runId)
    return run
  }

  const handlers: MessageHandlers = {
    response: (message) => requests.resolve(message.id, message.value),
    'query-progress': (message) =>
      queryProgress.get(message.progressId)?.(message.progress),
    error: (message) =>
      requests.reject(message.id, SignetError.fromJSON(message.error)),
    'run-event': (message) => runs.get(message.runId)?.event(message.event),
    'run-result': (message) => endRun(message.runId)?.finish(message.result),
    'run-error': (message) =>
      endRun(message.runId)?.fail(SignetError.fromJSON(message.error)),
    'subscription-event': (message) =>
      subscriptions.get(message.subscriptionId)?.(message.event)
  }

  const rejectInvalid = (raw: unknown, issues: z.ZodError): void => {
    const error = invalidMessage(issues)
    logger.warn('invalid RPC message', { issues: error.data?.issues })
    const id = referencedId(raw)
    if (id !== undefined) requests.reject(id, error)
  }

  const onMessage = (raw: unknown): void => {
    const parsed = messageSchema.safeParse(raw)
    if (!parsed.success) {
      rejectInvalid(raw, parsed.error)
      return
    }
    ;(handlers[parsed.data.type] as (message: Message) => void)(parsed.data)
  }

  const onClose = (): void => {
    requests.close()
    subscriptions.clear()
    queryProgress.clear()
    for (const runId of [...runs.keys()]) endRun(runId)?.fail(disconnected())
  }

  transport.onMessage(onMessage)
  transport.onClose(onClose)

  return {
    listDevices: () => query({ method: 'listDevices', args: [] }),
    deviceStatus: (udid) => query({ method: 'deviceStatus', args: [udid] }),
    deviceApps: (udid) => query({ method: 'deviceApps', args: [udid] }),
    revealDeveloperMode: (udid) =>
      query({ method: 'revealDeveloperMode', args: [udid] }),
    systemCheck: () => query({ method: 'systemCheck', args: [] }),
    pairDevice: (udid) => query({ method: 'pairDevice', args: [udid] }),
    codePairedDevices: () => query({ method: 'codePairedDevices', args: [] }),
    forgetCodePaired: (udid) =>
      query({ method: 'forgetCodePaired', args: [udid] }),
    listAccounts: () => query({ method: 'listAccounts', args: [] }),
    canSaveAccounts: () => query({ method: 'canSaveAccounts', args: [] }),
    listSources: (signal) => query({ method: 'listSources', args: [] }, signal),
    sourceApps: (signal) => query({ method: 'sourceApps', args: [] }, signal),
    appIcon: (url, signal) => query({ method: 'appIcon', args: [url] }, signal),
    checkSource: (url, signal) =>
      query({ method: 'checkSource', args: [url] }, signal),
    addSource: (url, signal) =>
      query({ method: 'addSource', args: [url] }, signal),
    removeSource: (id) => query({ method: 'removeSource', args: [id] }),
    setSourceEnabled: (id, enabled) =>
      query({ method: 'setSourceEnabled', args: [id, enabled] }),
    refreshSources: (id, signal) =>
      query({ method: 'refreshSources', args: [id] }, signal),
    anisetteServers: () => query({ method: 'anisetteServers', args: [] }),
    chooseAnisetteServer: (choice) =>
      query({ method: 'chooseAnisetteServer', args: [choice] }),
    addAnisetteServer: (input) =>
      query({ method: 'addAnisetteServer', args: [input] }),
    updateAnisetteServer: (address, input) =>
      query({ method: 'updateAnisetteServer', args: [address, input] }),
    removeAnisetteServer: (address) =>
      query({ method: 'removeAnisetteServer', args: [address] }),
    testAnisetteServer: (address) =>
      query({ method: 'testAnisetteServer', args: [address] }),
    updateAnisetteServerList: () =>
      query({ method: 'updateAnisetteServerList', args: [] }),
    revokeCertificate: (teamQuery, serialNumber, signal) =>
      query(
        { method: 'revokeCertificate', args: [teamQuery, serialNumber] },
        signal
      ),
    deleteAppId: (teamQuery, appIdId, signal) =>
      query({ method: 'deleteAppId', args: [teamQuery, appIdId] }, signal),
    appGroups: (teamQuery, signal) =>
      query({ method: 'appGroups', args: [teamQuery] }, signal),
    registeredDevices: (teamQuery, signal) =>
      query({ method: 'registeredDevices', args: [teamQuery] }, signal),
    deviceProfiles: (udid) => query({ method: 'deviceProfiles', args: [udid] }),
    removeDeviceProfiles: (udid, uuids) =>
      query({ method: 'removeDeviceProfiles', args: [udid, [...uuids]] }),
    pairingFiles: ({ udid, teamIds }) =>
      query({
        method: 'pairingFiles',
        args: [{ udid, teamIds: [...teamIds] }]
      }),
    placeAppPairing: ({ teamIds, ...input }) =>
      query({
        method: 'placeAppPairing',
        args: [{ ...input, teamIds: [...teamIds] }]
      }),
    removeAppPairing: ({ teamIds, ...input }) =>
      query({
        method: 'removeAppPairing',
        args: [{ ...input, teamIds: [...teamIds] }]
      }),
    newRemotePairing: ({ udid, teamIds }) =>
      query({
        method: 'newRemotePairing',
        args: [{ udid, teamIds: [...teamIds] }]
      }),
    devicePairingFile: (udid) =>
      query({ method: 'devicePairingFile', args: [udid] }),
    exportCertificate: (team, password, signal) =>
      query({ method: 'exportCertificate', args: [team, password] }, signal),
    importCertificate: (team, p12, password, signal) =>
      query(
        {
          method: 'importCertificate',
          args: [team, new Uint8Array(p12), password]
        },
        signal
      ),
    installedApps: (installedQuery) =>
      query({
        method: 'installedApps',
        args: [{ ...installedQuery, teamIds: [...installedQuery.teamIds] }]
      }),
    removeApp: (input) => query({ method: 'removeApp', args: [input] }),
    refreshPlan: (planQuery, signal) =>
      query(
        {
          method: 'refreshPlan',
          args: [{ ...planQuery, bundleIds: [...planQuery.bundleIds] }]
        },
        signal
      ),
    checkSideStore: (sideStoreQuery, signal) =>
      query({ method: 'checkSideStore', args: [sideStoreQuery] }, signal),
    signOut: (accountId) => query({ method: 'signOut', args: [accountId] }),
    listTeams: (accountId, signal) =>
      query({ method: 'listTeams', args: [accountId] }, signal),
    catalogApps: (signal) => query({ method: 'catalogApps', args: [] }, signal),
    catalogReleases: (appId, channel, signal) =>
      query({ method: 'catalogReleases', args: [appId, channel] }, signal),
    recommendedChannel: (appId, iosVersion, signal) =>
      query(
        { method: 'recommendedChannel', args: [appId, iosVersion] },
        signal
      ),
    appIdQuota: (teamQuery, signal) =>
      query({ method: 'appIdQuota', args: [teamQuery] }, signal),
    listCertificates: (teamQuery, signal) =>
      query({ method: 'listCertificates', args: [teamQuery] }, signal),
    planInstall: (input, options) => {
      if (!options?.onProgress)
        return query<InstallPlan>(
          { method: 'planInstall', args: [input] },
          options?.signal
        )
      const progressId = crypto.randomUUID()
      queryProgress.set(progressId, options.onProgress)

      return query<InstallPlan>(
        { method: 'planInstall', args: [input] },
        options.signal,
        progressId
      ).finally(() => queryProgress.delete(progressId))
    },
    installSideStore: (input, options) =>
      start({ command: 'installSideStore', input }, options),
    installApps: (input, options) =>
      start({ command: 'installApps', input }, options),
    refreshApps: (input, options) =>
      start({ command: 'refreshApps', input }, options),
    repairSideStore: (input, options) =>
      start({ command: 'repairSideStore', input }, options),
    placePairing: (input, options) =>
      start({ command: 'placePairing', input }, options),
    signIn: (input, options) => start({ command: 'signIn', input }, options),
    pairByCode: (input, options) =>
      start({ command: 'pairByCode', input }, options),
    watchPairableDevices,
    watchDevices,
    classify,
    logs,
    downloadCache: () =>
      requests.send({
        type: 'download-cache'
      }) as Promise<DownloadCacheStats | null>,
    clearDownloadCache: () =>
      requests.send({
        type: 'clear-download-cache'
      }) as Promise<DownloadCacheStats | null>,
    chooseIpas: (options) =>
      requests.send(
        compact({ type: 'choose-ipas' as const, options })
      ) as Promise<readonly ChosenIpa[]>,
    chooseSaveFolder: async () =>
      ((await requests.send({
        type: 'choose-save-folder'
      })) as ChosenFolder | null) ?? undefined
  }
}
