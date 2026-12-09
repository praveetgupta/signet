import { ErrorCode } from '@kernel/errors/codes.ts'
import { SignetError } from '@kernel/errors/signet-error.ts'

export const failXmlPlist = (message: string, position: number): never => {
  throw new SignetError(ErrorCode.InvalidPlist, {
    message: `XML plist: ${message}`,
    data: { position }
  })
}
