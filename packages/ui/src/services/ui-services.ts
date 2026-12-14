import { createContext } from 'react'

import type { Logger } from '@signet/kernel'
import type { EngineClient, UpdateSource } from '@signet/rpc'
import type { PreferencesStore } from '@ui/services/preferences/preferences-store.ts'
import type { ClipboardWriter } from '@ui/services/system/clipboard.ts'
import type { FileSaver } from '@ui/services/system/file-saver.ts'
import type { LinkOpener } from '@ui/services/system/link-opener.ts'
import type { LocaleSource } from '@ui/services/system/locale-source.ts'
import type {
  AttentionNotificationsHost,
  BackgroundModeHost,
  ColorSchemeSource,
  HostSystem
} from '@ui/services/system/types.ts'

/** Everything the UI gets from its host, swapped per environment (browser, Electron renderer, tests). */
export type UiServices = {
  /** `App` scopes it to `ui`; features add their own child scope (`ui.theme`, `ui.router`, `ui.i18n`). */
  readonly logger: Logger
  readonly preferences: PreferencesStore
  readonly colorScheme: ColorSchemeSource
  readonly localeSource: LocaleSource
  /** The Engine: over the Electron MessagePort in the desktop app, a fake one over the memory transport elsewhere. */
  readonly engine: EngineClient
  readonly clipboard: ClipboardWriter
  /** Saves text as a file the user keeps (Save in Logs). */
  readonly files: FileSaver
  /**
   * The host-issued id of a file dropped on the window, to name it to the Engine. Electron registers the real path
   * in main and returns only the id. A plain browser gives the file's name, which only the fake Engine accepts.
   */
  readonly droppedFileId: (file: File) => Promise<string | undefined>
  /** Opens a web page in the user's browser. */
  readonly links: LinkOpener
  /** The system the host runs on, for fixes that differ between macOS, Windows and Linux. */
  readonly system: HostSystem
  /** The host OS family and version when Electron knows it, for user-initiated reports only. */
  readonly systemDetail?: string
  /** The desktop host's close-to-background preference; absent in a plain browser and in tests unless provided. */
  readonly backgroundMode?: BackgroundModeHost
  /** Native attention notifications for an unattended run; absent where the host cannot show them. */
  readonly notifications?: AttentionNotificationsHost
  /** Shown in copied diagnostics, in the sidebar and in What's new. */
  readonly appVersion: string
  /** Updating Signet on launch: the main process's updater in the desktop app, idle (or scripted) elsewhere. */
  readonly updates: UpdateSource
}

export const UiServicesContext = createContext<UiServices | undefined>(
  undefined
)
