import { SignetError } from '@ipaforge/kernel'

/** `code (message) {data}`, leaving out a message that only repeats the code and empty data. */
export const describeError = (error: unknown): string => {
  if (!(error instanceof SignetError)) return String(error)
  const message = error.message !== error.code ? ` (${error.message})` : ''
  const data = error.data ? ` ${JSON.stringify(error.data)}` : ''

  return `${error.code}${message}${data}`
}
