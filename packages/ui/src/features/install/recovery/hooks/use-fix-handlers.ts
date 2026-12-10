import { useNavigate } from '@tanstack/react-router'

import { usePairDevice } from '@ui/features/devices/hooks/use-pair-device.ts'
import type { FixHandlers } from '@ui/features/install/recovery/types.ts'
import { otherChannel } from '@ui/features/install/recovery/utils/other-channel.ts'
import { ANISETTE_CARD_ID } from '@ui/features/settings/anisette/constants.ts'
import { useRun } from '@ui/hooks/use-run.ts'
import { useUiServices } from '@ui/hooks/use-ui-services.ts'
import type { ActiveRun } from '@ui/state/active-run/types.ts'

/**
 * What each kind of fix does for a failed run: continue from the checkpoint (or start again without one), ask the
 * device to trust this computer and then continue, open the Apple ID, team or replacement-IPA picker, import an
 * IPA the install needs, start again on the other channel, check for a Signet update, return to the editable app list, or open the anisette servers in Settings.
 */
export const useFixHandlers = (
  run: ActiveRun,
  onChooseAccount: () => void,
  onChooseTeam: () => void,
  onChooseIpa: () => void,
  onImportIpa: () => void
): FixHandlers & { readonly isPairing: boolean } => {
  const { resume, restart, dismiss } = useRun()
  const { updates } = useUiServices()
  const pair = usePairDevice(run.input.udid)
  const navigate = useNavigate()
  const onContinue = () => (run.view.checkpoint ? resume() : restart({}))

  return {
    resume: onContinue,
    pair: () => pair.mutate(undefined, { onSuccess: onContinue }),
    account: onChooseAccount,
    team: onChooseTeam,
    ipa: onChooseIpa,
    import: onImportIpa,
    update: () => updates.retry(),
    edit: dismiss,
    tryAnyway: () => restart({ tryAnyway: true }),
    channel: () => {
      if (run.kind === 'sidestore')
        restart({ channel: otherChannel(run.input.channel) })
    },
    settings: () => {
      void navigate({ to: '/settings', hash: ANISETTE_CARD_ID })
    },
    isPairing: pair.isPending
  }
}
