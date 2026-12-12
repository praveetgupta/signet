import { describe, expect, it, vi } from 'vitest'

import { XCODE_APP } from '@apple/application/app-token.ts'
import { resumeAccount } from '@apple/application/apple-accounts.ts'
import type { AccountStore, ResumeServices } from '@apple/application/types.ts'
import type { AppleSession } from '@apple/domain/types.ts'
import type { AppleDeps } from '@apple/types.ts'
import {
  createLogger,
  ErrorCode,
  type LogRecord,
  REDACTED,
  SignetError
} from '@signet/kernel'

const ID = 'someone@example.com'
const PASSWORD = 'test-password'

const session: AppleSession = {
  appleId: ID,
  adsid: '000123-45-abcd',
  idmsToken: 'test-idms-token',
  sessionKey: new Uint8Array([1, 2, 3]),
  cookie: new Uint8Array([4, 5, 6]),
  anisetteServer: 'Example'
}

const expired = new SignetError(ErrorCode.SessionExpired, {
  data: { request: 'apptokens', gsaCode: -22406, hsc: 401 }
})

const setup = (options: { password?: string; tokenError?: unknown }) => {
  const records: LogRecord[] = []
  const logger = createLogger({
    level: 'debug',
    sink: (record) => records.push(record)
  })
  const accounts = {
    list: async () => [
      { id: ID, appleId: ID, health: { bannedOnDevices: [] } }
    ],
    session: async () => session,
    password: async () => options.password,
    update: vi.fn(async () => ({})),
    save: vi.fn(async () => ({}))
  } as unknown as AccountStore & {
    save: ReturnType<typeof vi.fn>
  }
  const signIn = vi.fn(async () => ({
    kind: 'signed_in' as const,
    session: { ...session, idmsToken: 'test-renewed-token' }
  }))
  const appToken = vi.fn(async () => {
    if (options.tokenError) throw options.tokenError
    return { app: 'x', token: 't', expiresAt: new Date(1) }
  })
  const services: ResumeServices = {
    deps: {
      logger,
      clock: { now: () => new Date(0) }
    } as unknown as AppleDeps,
    accounts,
    tokens: { appToken },
    signIn: { signIn }
  }

  return { services, records, signIn, accounts, appToken }
}

const logged = (records: LogRecord[]) => JSON.stringify(records)

describe('resumeAccount', () => {
  it('reuses the saved session while Apple accepts it', async () => {
    const { services, signIn } = setup({})
    expect(await resumeAccount(services, ID)).toEqual({
      kind: 'signed_in',
      session
    })
    expect(signIn).not.toHaveBeenCalled()
  })

  it('signs in again with the saved password when the session expired, without asking', async () => {
    const { services, signIn, accounts, records } = setup({
      password: PASSWORD,
      tokenError: expired
    })
    const result = await resumeAccount(services, ID)

    expect(result.kind).toBe('signed_in')
    expect(signIn).toHaveBeenCalledWith({
      appleId: ID,
      password: PASSWORD,
      sendCode: true
    })
    expect(accounts.save).toHaveBeenCalledTimes(1)
    expect(records.map((record) => record.msg)).toContain(
      'signing in again with the saved password'
    )
  })

  it('in the background, stops at a second factor without asking Apple to send a code', async () => {
    const { services, signIn, accounts } = setup({
      password: PASSWORD,
      tokenError: expired
    })
    signIn.mockResolvedValueOnce({
      kind: 'two_factor',
      challenge: {}
    } as never)

    expect(await resumeAccount(services, ID, { interactive: false })).toEqual({
      kind: 'needs_code',
      appleId: ID
    })
    expect(signIn).toHaveBeenCalledWith({
      appleId: ID,
      password: PASSWORD,
      sendCode: false
    })
    expect(accounts.save).not.toHaveBeenCalled()
  })

  it('needs the password when the session expired and none is saved, logging why', async () => {
    const { services, records } = setup({ tokenError: expired })

    expect(await resumeAccount(services, ID)).toEqual({
      kind: 'needs_password',
      appleId: ID
    })
    const refusal = records.find(
      (record) => record.msg === 'saved session not accepted'
    )
    expect(refusal?.level).toBe('info')
    expect(refusal?.fields).toMatchObject({
      account: REDACTED,
      code: ErrorCode.SessionExpired,
      request: 'apptokens',
      gsaCode: -22406,
      hsc: 401
    })
    expect(records.map((record) => record.msg)).toContain(
      'no saved password; the password is needed'
    )
  })

  it('passes cancellation into session validation and renewal sign-in', async () => {
    const { services, signIn, appToken } = setup({
      password: PASSWORD,
      tokenError: expired
    })
    const controller = new AbortController()

    await resumeAccount(services, ID, { signal: controller.signal })

    expect(appToken).toHaveBeenCalledWith(session, XCODE_APP, controller.signal)
    expect(signIn).toHaveBeenCalledWith({
      appleId: ID,
      password: PASSWORD,
      sendCode: true,
      signal: controller.signal
    })
  })

  it('never logs the account, session, tokens or password', async () => {
    const { services, records } = setup({
      password: PASSWORD,
      tokenError: expired
    })
    await resumeAccount(services, ID)

    const text = logged(records)
    expect(text).not.toContain(ID)
    expect(text).not.toContain(PASSWORD)
    expect(text).not.toContain('test-idms-token')
    expect(text).not.toContain('test-renewed-token')
  })

  it('passes on a failure that is not an expired session', async () => {
    const { services } = setup({
      tokenError: new SignetError(ErrorCode.AnisetteUnavailable)
    })
    await expect(resumeAccount(services, ID)).rejects.toMatchObject({
      code: ErrorCode.AnisetteUnavailable
    })
  })
})
