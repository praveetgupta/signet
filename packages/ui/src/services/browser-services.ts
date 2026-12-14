import {
  createLogger,
  isLevelAtLeast,
  type LogLevel,
  type LogRecord
} from '@signet/kernel'
import type { EngineClient, UpdateSource } from '@signet/rpc'
import { consoleLogSink } from '@ui/services/logging/console-log-sink.ts'
import { createLocalStoragePreferences } from '@ui/services/preferences/local-storage-preferences.ts'
import { createNavigatorClipboard } from '@ui/services/system/clipboard.ts'
import { createMediaColorSchemeSource } from '@ui/services/system/color-scheme-source.ts'
import { createDownloadFileSaver } from '@ui/services/system/file-saver.ts'
import { hostSystem } from '@ui/services/system/host-system.ts'
import { createWindowLinkOpener } from '@ui/services/system/link-opener.ts'
import { createNavigatorLocaleSource } from '@ui/services/system/locale-source.ts'
import type {
  AttentionNotificationsHost,
  BackgroundModeHost
} from '@ui/services/system/types.ts'
import type { UiServices } from '@ui/services/ui-services.ts'
import { createFixedUpdateSource } from '@ui/services/updates/fixed-update-source.ts'

export type BrowserServicesOptions = {
  readonly logLevel: LogLevel
  /** Built by the host: over the memory transport in a browser, over the MessagePort in Electron. */
  readonly engine: (logger: UiServices['logger']) => EngineClient
  readonly appVersion: string
  /** The Electron renderer's: the host-issued id of a dropped file. Default: its name (for the fake Engine). */
  readonly droppedFileId?: (file: File) => Promise<string | undefined>
  /** The Electron renderer's: the main process's updater. Default: idle, nothing to update. */
  readonly updates?: UpdateSource
  /** The desktop host's close-to-background preference, when its preload exposed one. */
  readonly backgroundMode?: BackgroundModeHost
  /** The desktop host's native attention notifications, when its preload exposed them. */
  readonly notifications?: AttentionNotificationsHost
  /** The desktop host's OS family and version, when its preload exposed it. */
  readonly systemDetail?: string
}

/**
 * Services for a browser window (a plain one or the Electron renderer): console logs, localStorage preferences,
 * the OS colour scheme and languages, the clipboard, opening links, and the Engine the host connects.
 */
export const createBrowserServices = (
  host: Window,
  {
    logLevel,
    engine,
    appVersion,
    droppedFileId = async (file) => file.name,
    updates = createFixedUpdateSource(),
    backgroundMode,
    notifications,
    systemDetail
  }: BrowserServicesOptions
): UiServices => {
  // Every record goes to the Engine's log buffer (it keeps those at its own level), so the log viewer shows the
  // UI's lines with the Engine's; the console gets them from `logLevel` up.
  let toEngine: ((record: LogRecord) => void) | undefined
  const logger = createLogger({
    level: 'debug',
    sink: (record) => {
      if (isLevelAtLeast(record.level, logLevel)) consoleLogSink(record)
      toEngine?.(record)
    }
  })
  const client = engine(logger)
  toEngine = client.logs.write

  return {
    logger,
    preferences: createLocalStoragePreferences(host.localStorage),
    colorScheme: createMediaColorSchemeSource(host.matchMedia.bind(host)),
    localeSource: createNavigatorLocaleSource(host.navigator),
    engine: client,
    clipboard: createNavigatorClipboard(host.navigator),
    files: createDownloadFileSaver({ document: host.document, URL }),
    droppedFileId,
    links: createWindowLinkOpener(host),
    system: hostSystem(host.navigator.userAgent),
    ...(backgroundMode ? { backgroundMode } : {}),
    ...(notifications ? { notifications } : {}),
    ...(systemDetail ? { systemDetail } : {}),
    appVersion,
    updates
  }
}
