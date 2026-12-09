import { describe, expect, it } from 'vitest'

import {
  asSignetError,
  isAbort,
  isTransient
} from '@installer/pipeline/errors.ts'
import { ErrorCode, SignetError } from '@ipaforge/kernel'

describe('pipeline errors', () => {
  it('treats only catalogued network and device errors as transient', () => {
    expect(isTransient(new SignetError(ErrorCode.Offline))).toBe(true)
    expect(isTransient(new SignetError(ErrorCode.DeviceLocked))).toBe(false)
    expect(isTransient(new TypeError('bug'))).toBe(false)
  })

  it('recognises an abort from the signal or the error code', () => {
    const live = new AbortController().signal
    expect(isAbort(new SignetError(ErrorCode.Aborted), live)).toBe(true)
    expect(isAbort(new SignetError(ErrorCode.Offline), live)).toBe(false)
    expect(isAbort(new TypeError('bug'), AbortSignal.abort())).toBe(true)
  })

  it('keeps an SignetError and wraps anything else with the step id', () => {
    const known = new SignetError(ErrorCode.DeviceLocked)
    expect(asSignetError(known, 'upload')).toBe(known)
    const wrapped = asSignetError(new TypeError('bug'), 'upload')
    expect(wrapped.code).toBe(ErrorCode.StepFailed)
    expect(wrapped.data).toEqual({ step: 'upload' })
  })
})
