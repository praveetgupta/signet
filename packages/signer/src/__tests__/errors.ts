// Test-only: what a call failed with, for the test body to assert on.

import { SignetError } from '@ipaforge/kernel'

/** The code of the SignetError `run` throws; `undefined` when it returns. Other errors propagate. */
export const thrownCode = (run: () => unknown): string | undefined => {
  try {
    run()
  } catch (error) {
    if (error instanceof SignetError) return error.code
    throw error
  }
  return undefined
}

/** The SignetError `run` rejects or throws with; `undefined` when it succeeds. Other errors propagate. */
export const rejection = async (
  run: Promise<unknown> | (() => unknown)
): Promise<SignetError | undefined> => {
  try {
    await (typeof run === 'function' ? run() : run)
  } catch (error) {
    if (error instanceof SignetError) return error
    throw error
  }
  return undefined
}
