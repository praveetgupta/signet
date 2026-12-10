/** The narrow attention-notification bridge: one boolean answer, no application paths or process details. */

export const NOTIFICATIONS_GLOBAL = 'signetNotifications'
export const ATTENTION_NOTIFICATION_CHANNEL = 'signet:notifications:attention'

export type AttentionNotificationBridge = {
  /** Shows one attention notification; false means the host could not and the caller should reveal the window. */
  showAttention(input: {
    kind: 'automatic-refresh-question' | 'automatic-refresh-failed'
    title: string
    body: string
  }): Promise<boolean>
}
