import { useTranslation } from 'react-i18next'

import { toSignetError } from '@signet/kernel'
import { ChoiceButton } from '@ui/components/prompts/choice-button.tsx'
import { PromptShell } from '@ui/components/prompts/prompt-shell.tsx'
import { useAccounts } from '@ui/hooks/queries/use-accounts.ts'
import { useTeams } from '@ui/hooks/queries/use-teams.ts'
import { errorBodyKey, errorTitleKey } from '@ui/i18n/required-keys.ts'

type ChooseTeamDialogProps = {
  /** The Apple ID whose team signs the install. */
  accountId: string
  /** The team the failed run used, when it was chosen up front. */
  currentId?: string | undefined
  onChoose: (teamId: string) => void
  onClose: () => void
}

/** The Apple ID's teams to start the install again with; the chosen one is passed to the run, then remembered. */
export const ChooseTeamDialog = ({
  accountId,
  currentId,
  onChoose,
  onClose
}: ChooseTeamDialogProps) => {
  const { t } = useTranslation()
  const answer = useTeams(accountId)
  const accounts = useAccounts().data ?? []
  const rememberedId = accounts.find(
    (account) => account.id === accountId
  )?.teamId
  const usedId = currentId ?? rememberedId
  const teams = answer.data?.kind === 'teams' ? answer.data.teams : []
  const error = answer.error ? toSignetError(answer.error) : undefined
  const choose = (teamId: string) => () => onChoose(teamId)

  return (
    <PromptShell
      title={t('prompts.team.title')}
      description={t('prompts.team.body')}
      declineLabelKey="prompts.cancel"
      onDecline={onClose}
    >
      {answer.isPending ? (
        <p className="text-muted text-sm">{t('accounts.state.checking')}</p>
      ) : null}
      {answer.data?.kind === 'sign-in-needed' ? (
        <p className="text-muted text-sm">
          {t('errors.apple.session_expired.body')}
        </p>
      ) : null}
      {error ? (
        <div className="text-danger-soft-foreground text-sm">
          <p className="font-semibold">{t(errorTitleKey(error.code))}</p>
          <p>{t(errorBodyKey(error.code))}</p>
        </div>
      ) : null}
      {teams.map((team) => (
        <ChoiceButton
          key={team.id}
          title={
            team.isFree
              ? t('accounts.freeTeam', { name: team.name })
              : team.name
          }
          description={t(
            team.isFree ? 'prompts.team.free' : 'prompts.team.paid'
          )}
          isDisabled={team.id === usedId && teams.length > 1}
          onPress={choose(team.id)}
        />
      ))}
    </PromptShell>
  )
}
