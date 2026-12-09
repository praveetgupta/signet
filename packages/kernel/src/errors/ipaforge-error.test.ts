import { describe, expect, it } from 'vitest'

import { ErrorCode, isErrorCode } from '@kernel/errors/codes.ts'
import {
  isSignetError,
  SignetError,
  toSignetError
} from '@kernel/errors/ipaforge-error.ts'

describe('SignetError', () => {
  it('carries code, data and cause', () => {
    const cause = new Error('socket closed')
    const error = new SignetError(ErrorCode.DeviceLocked, {
      cause,
      data: { udid: 'x' }
    })

    expect(error.code).toBe('device.locked')
    expect(error.data).toEqual({ udid: 'x' })
    expect(error.cause).toBe(cause)
    expect(error.message).toBe('device.locked')
    expect(isSignetError(error)).toBe(true)
  })

  it('round-trips through JSON including the cause chain', () => {
    const inner = new SignetError(ErrorCode.Offline, {
      message: 'dns failed'
    })
    const outer = new SignetError(ErrorCode.AnisetteUnavailable, {
      cause: inner,
      data: { servers: 3 }
    })

    const restored = SignetError.fromJSON(JSON.parse(JSON.stringify(outer)))

    expect(restored.code).toBe(ErrorCode.AnisetteUnavailable)
    expect(restored.data).toEqual({ servers: 3 })
    expect(restored.cause).toBeInstanceOf(SignetError)
    expect((restored.cause as SignetError).code).toBe(ErrorCode.Offline)
    expect((restored.cause as SignetError).message).toBe('dns failed')
  })

  it('serializes foreign causes as plain errors', () => {
    const outer = new SignetError(ErrorCode.Unexpected, {
      cause: new TypeError('bad')
    })
    const json = outer.toJSON()

    expect(json.cause).toEqual({ name: 'TypeError', message: 'bad' })
    const restored = SignetError.fromJSON(json)
    expect((restored.cause as Error).name).toBe('TypeError')
  })

  it('stops serializing absurdly deep cause chains', () => {
    let error: Error = new Error('root')
    for (let i = 0; i < 50; i++)
      error = new Error(`level ${i}`, { cause: error })
    let depth = 0
    for (
      let node = new SignetError(ErrorCode.Unexpected, {
        cause: error
      }).toJSON();
      node.cause;
      node = node.cause
    )
      depth++
    expect(depth).toBeLessThanOrEqual(9)
  })
})

describe('toSignetError', () => {
  it('returns SignetErrors unchanged', () => {
    const error = new SignetError(ErrorCode.ZipSlip)
    expect(toSignetError(error)).toBe(error)
  })

  it.each([
    ['a string', 'boom', 'boom'],
    ['a number', 42, '42'],
    ['an Error', new Error('kaput'), 'kaput'],
    ['an object', { reason: 'nope' }, '{"reason":"nope"}']
  ])('wraps %s with the fallback code', (_label, thrown, message) => {
    const error = toSignetError(thrown, ErrorCode.InvalidMachO)
    expect(error.code).toBe(ErrorCode.InvalidMachO)
    expect(error.cause).toBe(thrown)
    expect(error.message).toBe(message)
  })

  it('maps aborts to internal.aborted', () => {
    const controller = new AbortController()
    controller.abort()
    expect(toSignetError(controller.signal.reason).code).toBe(ErrorCode.Aborted)
  })

  it('defaults to internal.unexpected', () => {
    expect(toSignetError(undefined).code).toBe(ErrorCode.Unexpected)
  })
})

describe('isErrorCode', () => {
  it('recognises catalogued codes only', () => {
    expect(isErrorCode('device.locked')).toBe(true)
    expect(isErrorCode('device.unknown')).toBe(false)
    expect(isErrorCode(1)).toBe(false)
  })
})
