import type { app } from 'electron'

import type { LoginAtLoginState as SharedLoginAtLoginState } from '@desktop/shared/types.ts'
import type { Logger } from '@signet/kernel'

export type LoginAtLoginState = SharedLoginAtLoginState

export type LoginItemsApp = Pick<
  typeof app,
  'getLoginItemSettings' | 'setLoginItemSettings'
>

export type LoginItemsControllerDeps = {
  readonly platform: NodeJS.Platform
  readonly app: LoginItemsApp
  readonly executablePath: string
  readonly logger: Logger
}

export type LoginItemsController = {
  state(): LoginAtLoginState
  setEnabled(enabled: boolean): LoginAtLoginState
}
