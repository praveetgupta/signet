// Opens a saved Apple account for a flow: its session when Apple still accepts it, else a sign-in with the saved
// password, else the password from the user. A second factor is completed through prompts.
import { ask } from '@installer/application/ask.ts'
import { completeTwoFactor } from '@installer/application/two-factor.ts'
import type { OpenedAccount } from '@installer/application/types.ts'
import { PromptKind } from '@installer/domain/prompts.ts'
import type { StepContext } from '@installer/pipeline/types.ts'
import type { InstallerDeps } from '@installer/types.ts'
import type { AppleSession, SavedAccount, SignInResult } from '@signet/apple'
import { compact, ErrorCode, SignetError } from '@signet/kernel'

const finish = async (
  deps: InstallerDeps,
  context: StepContext,
  result: SignInResult
): Promise<AppleSession> => {
  if (result.kind === 'signed_in') return result.session
  const session = await completeTwoFactor(
    context,
    result.challenge,
    deps.config.twoFactorAttempts
  )
  await deps.apple.accounts.save(session)
  return session
}

const signInWithPassword = async (
  deps: InstallerDeps,
  context: StepContext,
  appleId: string
) => {
  const password = await ask(context, PromptKind.Password, { appleId })
  const result = await deps.apple.signIn({
    appleId,
    password,
    signal: context.signal
  })
  if (result.kind === 'signed_in')
    await deps.apple.accounts.save(result.session)
  return result
}

/** Apple accepted the saved session as it was (same token), rather than a new one from the saved password. */
const isSameSession = (
  saved: AppleSession | undefined,
  resumed: AppleSession
): boolean =>
  saved !== undefined &&
  saved.adsid === resumed.adsid &&
  saved.idmsToken === resumed.idmsToken

export const signInAccount = async (
  deps: InstallerDeps,
  context: StepContext,
  accountId: string
): Promise<OpenedAccount> => {
  const saved = await deps.apple.accounts.session(accountId)
  const resumed = await deps.apple.resume(
    accountId,
    compact({ signal: context.signal })
  )
  if (resumed.kind === 'signed_in')
    return {
      session: resumed.session,
      how: isSameSession(saved, resumed.session) ? 'reused' : 'renewed'
    }
  if (resumed.kind === 'two_factor')
    return { session: await finish(deps, context, resumed), how: 'renewed' }
  // An interactive resume never stops at "needs a code"; asking for the password covers the remaining case.
  const result = await signInWithPassword(deps, context, resumed.appleId)

  return { session: await finish(deps, context, result), how: 'signed-in' }
}

/** Signs a saved account in again: what it still has (session, password) first, then prompts for the rest. */
export const signInSavedAccount = async (
  deps: InstallerDeps,
  context: StepContext,
  accountId: string
): Promise<SavedAccount> => {
  await signInAccount(deps, context, accountId)
  const account = (await deps.apple.accounts.list()).find(
    (candidate) => candidate.id === accountId
  )
  if (!account)
    throw new SignetError(ErrorCode.AccountNotFound, {
      data: { id: accountId }
    })
  return account
}

/**
 * Signs in an Apple ID that is not saved yet (the password and any second factor through prompts) and saves it.
 * With `rememberPassword` the password is saved too (only through the SecretStore), so an expired session can
 * be renewed without asking.
 */
export const signInNewAccount = async (
  deps: InstallerDeps,
  context: StepContext,
  appleId: string,
  rememberPassword = false
): Promise<SavedAccount> => {
  const password = await ask(context, PromptKind.Password, { appleId })
  const result = await deps.apple.signIn({
    appleId,
    password,
    signal: context.signal
  })
  const session =
    result.kind === 'signed_in'
      ? result.session
      : await completeTwoFactor(
          context,
          result.challenge,
          deps.config.twoFactorAttempts
        )

  return deps.apple.accounts.save(
    session,
    rememberPassword ? { rememberPassword: password } : {}
  )
}
