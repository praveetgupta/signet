// A shared last resort for framed device protocols: once an answer is late, the connection cannot be reused
// because that answer could otherwise arrive after the next request and be mistaken for its response.
import type { Link } from '@device/infrastructure/framing/link.ts'
import { ErrorCode, SignetError } from '@signet/kernel'

/** Races one answer with its silence budget; on timeout the connection is closed and the wait fails. */
export const withLinkAnswerTimeout = async <T>(
  link: Link,
  work: Promise<T>,
  what: string,
  answerTimeoutMs: number | undefined
): Promise<T> => {
  if (answerTimeoutMs === undefined) return work

  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      void link.close().catch(() => {})
      reject(
        new SignetError(ErrorCode.DeviceTimeout, {
          message: `${what} was silent for ${answerTimeoutMs} ms`,
          data: { service: what, silentMs: answerTimeoutMs }
        })
      )
    }, answerTimeoutMs)
  })

  try {
    return await Promise.race([work, expired])
  } finally {
    clearTimeout(timer)
  }
}
