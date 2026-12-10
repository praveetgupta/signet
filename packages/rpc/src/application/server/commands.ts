// Starts the Engine command a request names, once its inputs are ready.

import {
  exactCustomization,
  toInstallAppsInput,
  toRefreshAppsInput
} from '@rpc/application/server/inputs.ts'
import type { SaveFolders } from '@rpc/application/server/save-folders.ts'
import type {
  CommandStarters,
  Options,
  StartCommand
} from '@rpc/application/server/types.ts'
import type { ResolveIpa } from '@rpc/domain/ports/resolve-ipa.ts'
import type { CommandCall } from '@rpc/domain/protocol/types.ts'
import type { CommandOptions, Engine, RunHandle } from '@signet/installer'
import { compact } from '@signet/kernel'

/** The checkpoint store pairs every checkpoint with the command that made it, so its state has that command's type. */
const typed = <S>(options: Options): CommandOptions<S> =>
  options as CommandOptions<S>

const commandStarters = (
  engine: Engine,
  resolveIpa: ResolveIpa,
  saveFolders: SaveFolders
): CommandStarters => ({
  installSideStore: async (input, options) =>
    engine.installSideStore(compact(input), typed(options)),
  installApps: async (input, options, signal) =>
    engine.installApps(
      await toInstallAppsInput(
        input,
        { resolveIpa, engine, folderOf: saveFolders.pathOf },
        signal
      ),
      typed(options)
    ),
  refreshApps: async (input, options, signal) =>
    engine.refreshApps(
      await toRefreshAppsInput(input, { resolveIpa, engine }, signal),
      typed(options)
    ),
  repairSideStore: async (input, options) =>
    engine.repairSideStore(
      compact({
        ...input,
        customize: exactCustomization(input.customize)
      }),
      typed(options)
    ),
  placePairing: async (input, options) =>
    engine.placePairing(compact(input), typed(options)),
  signIn: async (input, options) =>
    engine.signIn(compact(input), typed(options)),
  pairByCode: async (input, options) =>
    engine.pairByCode(compact(input), typed(options))
})

export const createCommandStarter = (
  engine: Engine,
  resolveIpa: ResolveIpa,
  saveFolders: SaveFolders
): StartCommand => {
  const starters = commandStarters(engine, resolveIpa, saveFolders)

  // The union of starters cannot be called with the union of calls; `command` pairs them up.
  return (call, options, signal) =>
    (
      starters[call.command] as (
        input: CommandCall['input'],
        options: Options,
        signal: AbortSignal
      ) => Promise<RunHandle<unknown>>
    )(call.input, options, signal)
}
