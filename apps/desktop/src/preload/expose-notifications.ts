// Exposes only fixed-kind attention notifications and their boolean shown answer. The page receives neither
// Electron's Notification object nor ipcRenderer.
import type { NotificationBridgeDeps } from '@desktop/preload/types.ts'
import {
  ATTENTION_NOTIFICATION_CHANNEL,
  type AttentionNotificationBridge,
  NOTIFICATIONS_GLOBAL
} from '@desktop/shared/notifications.ts'

export const exposeNotifications = ({
  contextBridge,
  ipcRenderer
}: NotificationBridgeDeps) => {
  const notifications: AttentionNotificationBridge = {
    showAttention: async (input) =>
      (await ipcRenderer.invoke(ATTENTION_NOTIFICATION_CHANNEL, input)) === true
  }

  contextBridge.exposeInMainWorld(NOTIFICATIONS_GLOBAL, notifications)
}
