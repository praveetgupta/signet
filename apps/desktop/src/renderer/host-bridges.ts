import { BACKGROUND_MODE_GLOBAL } from '@desktop/shared/background-mode.ts'
import {
  FILE_REFERENCES_GLOBAL,
  type FileReferences
} from '@desktop/shared/file-references.ts'
import {
  type AttentionNotificationBridge,
  NOTIFICATIONS_GLOBAL
} from '@desktop/shared/notifications.ts'
import {
  SYSTEM_INFO_GLOBAL,
  type SystemInfoBridge
} from '@desktop/shared/system-info.ts'
import type { BackgroundModeBridge } from '@desktop/shared/types.ts'

/** The optional desktop services the preload exposes on the page, collected in one place for the UI services. */
export type HostServiceAddons = {
  readonly droppedFileId: (file: File) => Promise<string | undefined>
  readonly backgroundMode?: BackgroundModeBridge
  readonly notifications?: AttentionNotificationBridge
  readonly systemDetail?: string
}

const exposedAs = <T>(host: object, key: string) =>
  (host as Partial<Record<string, unknown>>)[key] as T | undefined

/** Reads only the preload's named globals; their absence is normal in tests or a damaged preload. */
export const hostServiceAddons = (host: object): HostServiceAddons => {
  const files = exposedAs<FileReferences>(host, FILE_REFERENCES_GLOBAL)
  const backgroundMode = exposedAs<BackgroundModeBridge>(
    host,
    BACKGROUND_MODE_GLOBAL
  )
  const notifications = exposedAs<AttentionNotificationBridge>(
    host,
    NOTIFICATIONS_GLOBAL
  )
  const systemInfo = exposedAs<SystemInfoBridge>(host, SYSTEM_INFO_GLOBAL)

  return {
    // A host-issued file id only for a dropped app archive; anything else gives undefined (unusable).
    droppedFileId: async (file) => (await files?.fileIdOf(file)) || undefined,
    ...(backgroundMode ? { backgroundMode } : {}),
    ...(notifications ? { notifications } : {}),
    ...(systemInfo?.detail ? { systemDetail: systemInfo.detail } : {})
  }
}
