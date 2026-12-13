// Electron main process: the app lifecycle, the hardening, the Engine, updating on launch and the one window.
//
// The Engine is built once, with the Node adapters (`createDesktopEngine`). Each page load of the window gets a
// fresh MessageChannelMain: the rpc server on one end, the other end posted to the page (`serveEngine`).
// The renderer never opens or names files itself: importing IPAs opens a file dialog here, a dropped file is
// registered by the preload here, and the resolver accepts only the opaque file ids this process issued.

import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MessageChannelMain,
  Notification,
  nativeImage,
  net,
  safeStorage,
  session,
  shell,
  Tray,
  type WebContents
} from 'electron'
import electronUpdater from 'electron-updater'

import { createFileDownloadCache } from '@desktop/main/adapters/download-cache.ts'
import {
  cleanupInterruptedDownloads,
  createFileDownloadStore,
  evictDownloadCache
} from '@desktop/main/adapters/file-download-store.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import type { DownloadCacheEviction } from '@desktop/main/adapters/types.ts'
import { APPLE_CONFIG_REFRESH_INTERVAL_MS } from '@desktop/main/apple-config/constants.ts'
import {
  loadAppleClientConfig,
  refreshAppleClientConfig
} from '@desktop/main/apple-config/load.ts'
import type { AppleConfigResult } from '@desktop/main/apple-config/types.ts'
import {
  createBackgroundController,
  shouldQuitWhenAllWindowsClose
} from '@desktop/main/background/controller.ts'
import { serveBackgroundMode } from '@desktop/main/background/serve.ts'
import { createBackgroundPreferenceStore } from '@desktop/main/background/store.ts'
import { createDesktopEngine } from '@desktop/main/engine.ts'
import { createMainLogging, type MainLogging } from '@desktop/main/logger.ts'
import {
  createLoginItemsController,
  shouldLaunchHidden
} from '@desktop/main/login-items/controller.ts'
import { serveAttentionNotifications } from '@desktop/main/notifications/serve.ts'
import { registerWindowsNotificationIdentity } from '@desktop/main/notifications/windows-identity.ts'
import { createIpaChooser } from '@desktop/main/rpc/choose-ipas.ts'
import { createSaveFolderChooser } from '@desktop/main/rpc/choose-save-folder.ts'
import { createIpaFileRegistry } from '@desktop/main/rpc/ipa-file-registry.ts'
import { serveIpaFileRegistration } from '@desktop/main/rpc/register-ipa-files.ts'
import { createIpaResolver } from '@desktop/main/rpc/resolve-ipa.ts'
import { serveEngine } from '@desktop/main/rpc/serve-engine.ts'
import { createDesktopSecrets } from '@desktop/main/secrets.ts'
import {
  lockDownWebContents,
  restrictPermissions
} from '@desktop/main/security.ts'
import { trustSystemCertificates } from '@desktop/main/system-trust.ts'
import type {
  RendererGoneHandler,
  RendererUnresponsiveHandler
} from '@desktop/main/types.ts'
import { electronUpdaterPort } from '@desktop/main/updates/electron-updater.ts'
import { createFetchJson } from '@desktop/main/updates/fetch-json.ts'
import { installKind } from '@desktop/main/updates/install-kind.ts'
import { serveUpdateState } from '@desktop/main/updates/serve-updates.ts'
import { createSigstoreVerifier } from '@desktop/main/updates/sigstore-verifier.ts'
import { createUpdateService } from '@desktop/main/updates/update-service.ts'
import {
  createMainWindow,
  shouldHideWindowOnClose
} from '@desktop/main/window.ts'
import {
  createRendererRecoveryHandler,
  createUnresponsiveRendererRecovery
} from '@desktop/main/window-recovery/controller.ts'
import { revealWindow } from '@desktop/main/window-reveal.ts'
import type { Logger } from '@signet/kernel'

/** Enough room for several large apps, while keeping old unused downloads from growing without bound. */
const DOWNLOAD_CACHE_MAX_BYTES = 4 * 1024 * 1024 * 1024

/** Wires the Engine (needs the app to be ready: safeStorage) and returns how a window connects to it. */
const createEngineConnector = async ({ logger, logs }: MainLogging) => {
  const dataDir = app.getPath('userData')
  const downloadsDir = join(dataDir, 'downloads')
  const logEviction = (result: DownloadCacheEviction): void => {
    if (result.removedFiles > 0 || result.failedFiles > 0)
      logger.info('evicted old cached downloads', {
        bytes: result.removedBytes,
        files: result.removedFiles,
        failed: result.failedFiles
      })
  }
  const secrets = createDesktopSecrets({
    dataDir,
    safeStorage,
    platform: process.platform,
    logger
  })
  const downloadStore = createFileDownloadStore(downloadsDir, {
    maxBytes: DOWNLOAD_CACHE_MAX_BYTES,
    onEvicted: logEviction,
    onEvictionError: (error) =>
      logger.warn('could not evict old cached downloads', { error })
  })
  const engine = createDesktopEngine({
    secrets,
    dataDir,
    downloadStore,
    logger
  })
  let appliedAppleConfigVersion: number | undefined
  const applyRemoteAppleConfig = (result: AppleConfigResult): void => {
    if (result.version === undefined || !result.overrides) return
    if (result.version === appliedAppleConfigVersion) return
    if (
      appliedAppleConfigVersion !== undefined &&
      result.version < appliedAppleConfigVersion
    )
      return
    engine.updateAppleConfig(result.overrides)
    appliedAppleConfigVersion = result.version
    logger.info(
      'applied signed Apple client configuration without restarting',
      {
        version: result.version
      }
    )
  }
  const appleConfigDeps = {
    http: createNodeHttpClient({ publicOnly: true }),
    cachePath: join(dataDir, 'apple-client-config.json'),
    tufCachePath: join(dataDir, 'sigstore-apple-config'),
    logger,
    onRemote: applyRemoteAppleConfig
  }
  const appleConfig = await loadAppleClientConfig(appleConfigDeps).catch(
    (error: unknown) => {
      logger.warn('could not load the signed Apple client configuration', {
        error
      })
      return { source: 'default' as const }
    }
  )
  applyRemoteAppleConfig(appleConfig)
  let appleConfigRefreshInFlight = false
  const appleConfigRefreshTimer = setInterval(() => {
    if (appleConfigRefreshInFlight) return
    appleConfigRefreshInFlight = true
    void refreshAppleClientConfig(appleConfigDeps).finally(() => {
      appleConfigRefreshInFlight = false
    })
  }, APPLE_CONFIG_REFRESH_INTERVAL_MS)
  appleConfigRefreshTimer.unref()
  void cleanupInterruptedDownloads(downloadsDir)
    .then(async (removed) => {
      if (removed > 0)
        logger.info('removed stale interrupted downloads', { count: removed })
      logEviction(
        await evictDownloadCache(downloadsDir, DOWNLOAD_CACHE_MAX_BYTES)
      )
    })
    .catch((error: unknown) =>
      logger.warn('could not clean the download cache', { error })
    )
  const ipaFiles = createIpaFileRegistry()
  const resolveIpa = createIpaResolver({
    files: ipaFiles,
    http: createNodeHttpClient({ publicOnly: true }),
    store: downloadStore
  })

  const connect = (contents: WebContents) =>
    serveEngine(contents, {
      engine,
      resolveIpa,
      logs,
      chooseIpas: createIpaChooser({
        files: ipaFiles,
        showOpenDialog: (options) => {
          const window = BrowserWindow.fromWebContents(contents)
          const settings = {
            properties: [...options.properties],
            filters: options.filters.map((filter) => ({
              ...filter,
              extensions: [...filter.extensions]
            }))
          }

          return window
            ? dialog.showOpenDialog(window, settings)
            : dialog.showOpenDialog(settings)
        }
      }),
      downloadCache: createFileDownloadCache(join(dataDir, 'downloads')),
      chooseSaveFolder: createSaveFolderChooser({
        showOpenDialog: (options) => {
          const window = BrowserWindow.fromWebContents(contents)
          const settings = { properties: [...options.properties] }

          return window
            ? dialog.showOpenDialog(window, settings)
            : dialog.showOpenDialog(settings)
        }
      }),
      logger,
      createChannel: () => new MessageChannelMain()
    })

  return { connect, ipaFiles }
}

/** The text of a file, if it is there. */
const readText = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

/** Updating on launch, each update checked against its release's Sigstore signature; a development build has nothing to update. */
const createUpdates = (logger: Logger) =>
  createUpdateService({
    updater: app.isPackaged
      ? electronUpdaterPort(
          electronUpdater.autoUpdater,
          logger,
          app.getVersion().includes('-')
        )
      : undefined,
    verifier: createSigstoreVerifier({
      fetchJson: createFetchJson((url) => net.fetch(url)),
      readFile,
      tufCachePath: join(app.getPath('userData'), 'sigstore')
    }),
    kind: installKind({
      platform: process.platform,
      appImage: process.env.APPIMAGE,
      resourcesPath: process.resourcesPath,
      execPath: process.execPath,
      productName: app.getName(),
      exists: existsSync,
      readText
    }),
    arch: process.arch,
    translated: app.runningUnderARM64Translation,
    logger
  })

let reopenWindow: (() => void) | undefined
let backgroundReadyForClose = () => false

const openWindow = (
  logger: Logger,
  connect: (contents: WebContents) => void,
  shouldHideOnClose: () => boolean = () => false,
  startHidden = false,
  onRendererGone?: RendererGoneHandler,
  onRendererUnresponsive?: RendererUnresponsiveHandler
): void => {
  createMainWindow(logger, connect, {
    shouldHideOnClose,
    startHidden,
    ...(onRendererGone ? { onRendererGone } : {}),
    ...(onRendererUnresponsive ? { onRendererUnresponsive } : {})
  }).catch((error: unknown) =>
    logger.error('could not open the window', { error })
  )
}

const start = (logging: MainLogging): void => {
  const { logger } = logging
  trustSystemCertificates(logger)
  app.on('web-contents-created', (_event, contents) =>
    lockDownWebContents(contents, logger, (url) => shell.openExternal(url))
  )
  // macOS keeps the app running without windows; every other OS quits with the last one unless a usable tray is
  // still the app's visible presence (a crashed window can be recreated from there).
  app.on('window-all-closed', () => {
    if (
      shouldQuitWhenAllWindowsClose({
        platform: process.platform,
        backgroundReady: backgroundReadyForClose()
      })
    )
      app.quit()
  })
  app
    .whenReady()
    .then(async () => {
      restrictPermissions(session.defaultSession, logger)
      if (process.platform === 'win32')
        registerWindowsNotificationIdentity(app, logger)
      logger.info('ready', {
        electron: process.versions.electron,
        platform: process.platform
      })
      const engineConnector = await createEngineConnector(logging)
      serveIpaFileRegistration(ipcMain, engineConnector.ipaFiles)
      const updates = createUpdates(logger)
      // The window shows the update screen until the check is done, and the update if there is one.
      updates.start()
      const connect = (contents: WebContents) => {
        engineConnector.connect(contents)
        serveUpdateState(contents, updates, () => new MessageChannelMain())
      }
      // Quitting to install an update replaces the app's files: no window may open from them meanwhile.
      let isQuitting = false
      app.on('before-quit', () => {
        isQuitting = true
        background?.destroy()
      })
      let background: ReturnType<typeof createBackgroundController> | undefined
      // electron-updater can close windows before `before-quit` while installing, so the update phase is part of
      // the decision too; an install must always be allowed to replace the running copy.
      const shouldHideOnClose = () =>
        shouldHideWindowOnClose({
          isQuitting,
          isInstallingUpdate: updates.current().phase === 'installing',
          backgroundMode: background?.shouldHideOnClose() ?? false
        })
      // The crash budget belongs to one window: automatic reloads cannot loop, while a window the user deliberately
      // opens again after that gets a fresh chance rather than being closed for an old crash.
      const open = (startHidden = false) => {
        const recovery = createUnresponsiveRendererRecovery({
          logger,
          isQuitting: () => isQuitting,
          recover: createRendererRecoveryHandler({
            logger,
            isQuitting: () => isQuitting
          })
        })
        openWindow(
          logger,
          connect,
          shouldHideOnClose,
          startHidden,
          recovery.gone,
          recovery.unresponsive
        )
      }
      const reveal = () =>
        revealWindow({
          openWindow: open,
          allWindows: () => BrowserWindow.getAllWindows()
        })
      // A hidden login launch cannot leave a failed update behind an invisible blocking screen: downloading and
      // installing need no user, but recovery does.
      updates.subscribe((state) => {
        if (state.phase === 'failed') reveal()
      })
      const packagedResource = (name: string) =>
        app.isPackaged
          ? join(process.resourcesPath, name)
          : join(import.meta.dirname, '../../build', name)
      background = createBackgroundController({
        preference: createBackgroundPreferenceStore(
          join(app.getPath('userData'), 'background-mode.json')
        ),
        platform: process.platform,
        openWindow: open,
        allWindows: () => BrowserWindow.getAllWindows(),
        trayIconPath: packagedResource('tray.ico'),
        templateIconPath: packagedResource('trayTemplate.png'),
        Tray,
        Menu,
        nativeImage,
        logger
      })
      const loginItems = createLoginItemsController({
        platform: process.platform,
        app,
        executablePath: process.execPath,
        logger
      })
      backgroundReadyForClose = () => background.shouldHideOnClose()
      serveBackgroundMode(ipcMain, background, loginItems, reveal)
      serveAttentionNotifications(ipcMain, {
        isSupported: () => Notification.isSupported(),
        create: (input) => new Notification(input),
        reveal,
        ...(process.platform === 'win32'
          ? {
              handleActivation: (listener: () => void) =>
                Notification.handleActivation(listener)
            }
          : {}),
        logger
      })
      reopenWindow = () => open()
      app.on('activate', () => {
        if (!isQuitting) reveal()
      })
      let wasOpenedAtLogin = false
      if (process.platform === 'darwin') {
        try {
          wasOpenedAtLogin = app.getLoginItemSettings().wasOpenedAtLogin
        } catch (error) {
          logger.warn('could not read whether Signet opened at login', {
            error
          })
        }
      }
      open(
        shouldLaunchHidden({
          platform: process.platform,
          argv: process.argv,
          wasOpenedAtLogin,
          backgroundReady: background.shouldHideOnClose()
        })
      )
    })
    .catch((error: unknown) => logger.error('could not start', { error }))
}

// Downloads, secrets and saved state are not safe for two simultaneous engines, so Signet is one desktop app instance.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0]
    if (!window) {
      reopenWindow?.()
      return
    }
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })
  start(createMainLogging())
} else {
  app.quit()
}
