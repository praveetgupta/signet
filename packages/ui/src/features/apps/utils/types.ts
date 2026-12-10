import type { Logger } from '@signet/kernel'
import type {
  AttentionNotificationsHost,
  BackgroundModeHost
} from '@ui/services/system/types.ts'

export type AutomaticAttentionInput = Parameters<
  AttentionNotificationsHost['showAttention']
>[0]

export type AutomaticAttentionOptions = {
  readonly focused: boolean
  readonly input: AutomaticAttentionInput
  readonly notifications?: AttentionNotificationsHost | undefined
  readonly backgroundMode?: BackgroundModeHost | undefined
  readonly logger: Logger
}
