// How the runner reads a step's failure: retry it, treat it as a cancellation, or report it.

import { TRANSIENT } from '@installer/pipeline/constants.ts'
import { ErrorCode, SignetError } from '@ipaforge/kernel'

export const isTransient = (error: unknown): boolean =>
  error instanceof SignetError && TRANSIENT.has(error.code)

export const isAbort = (error: unknown, signal: AbortSignal): boolean =>
  signal.aborted ||
  (error instanceof SignetError && error.code === ErrorCode.Aborted)

/** Keeps a `SignetError` as is; wraps anything else as `installer.step_failed` for `stepId`. */
export const asSignetError = (error: unknown, stepId: string): SignetError =>
  error instanceof SignetError
    ? error
    : new SignetError(ErrorCode.StepFailed, {
        cause: error,
        data: { step: stepId }
      })
