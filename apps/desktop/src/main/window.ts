import { join } from 'node:path'

import { app, BrowserWindow, screen, type WebContents } from 'electron'

import type {
  RendererGoneHandler,
  RendererUnresponsiveHandler
} from '@desktop/main/types.ts'
import type { Logger } from '@signet/kernel'

const WINDOW_MAX_WIDTH = 1440
const WINDOW_MAX_HEIGHT = 960
const WINDOW_MIN_WIDTH = 900
const WINDOW_MIN_HEIGHT = 600
const WINDOW_TITLE = 'Signet'

/** A roomy default that still fits smaller laptop displays. */
const initialWindowSize = () => {
  const workArea = screen.getPrimaryDisplay().workAreaSize

  return {
    width: Math.min(
      WINDOW_MAX_WIDTH,
      Math.max(WINDOW_MIN_WIDTH, Math.floor(workArea.width * 0.82))
    ),
    height: Math.min(
      WINDOW_MAX_HEIGHT,
      Math.max(WINDOW_MIN_HEIGHT, Math.floor(workArea.height * 0.84))
    )
  }
}

/** Built by electron-vite next to `out/main`: the CommonJS preload and the renderer's index.html. */
const PRELOAD_PATH = join(import.meta.dirname, '../preload/index.cjs')
const RENDERER_HTML_PATH = join(import.meta.dirname, '../renderer/index.html')
/** Set by `electron-vite dev` to the renderer's dev server; ignored in a packaged app. */
const DEV_SERVER_URL_ENV = 'ELECTRON_RENDERER_URL'

/** A renderer may answer again after a short busy spell; half a minute of silence is a freeze, not work. */
export const RENDERER_UNRESPONSIVE_GRACE_MS = 30_000

/** Closing hides only for a user opt-in outside a quit/update install; quitting and replacing the app must close. */
export const shouldHideWindowOnClose = ({
  isQuitting,
  isInstallingUpdate,
  backgroundMode
}: {
  isQuitting: boolean
  isInstallingUpdate: boolean
  backgroundMode: boolean
}): boolean => !isQuitting && !isInstallingUpdate && backgroundMode

const loadRenderer = (window: BrowserWindow, logger: Logger): Promise<void> => {
  const devServerUrl = app.isPackaged
    ? undefined
    : process.env[DEV_SERVER_URL_ENV]
  logger.info('loading the renderer', { from: devServerUrl ?? 'build' })
  return devServerUrl
    ? window.loadURL(devServerUrl)
    : window.loadFile(RENDERER_HTML_PATH)
}

/**
 * The one app window: an isolated, sandboxed renderer without Node, shown once its first frame is ready.
 * `connect` runs before the page loads, to serve the Engine to it.
 */
export const createMainWindow = async (
  logger: Logger,
  connect: (contents: WebContents) => void,
  options: {
    shouldHideOnClose?: () => boolean
    startHidden?: boolean
    onRendererGone?: RendererGoneHandler
    onRendererUnresponsive?: RendererUnresponsiveHandler
  } = {}
): Promise<BrowserWindow> => {
  const initialSize = initialWindowSize()
  const window = new BrowserWindow({
    width: initialSize.width,
    height: initialSize.height,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    title: WINDOW_TITLE,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  window.on('close', (event) => {
    if (!options.shouldHideOnClose?.()) return
    event.preventDefault()
    window.hide()
  })
  window.once('ready-to-show', () => {
    if (!options.startHidden) window.show()
  })
  let unresponsiveTimer: ReturnType<typeof setTimeout> | undefined
  const clearUnresponsiveTimer = () => {
    if (unresponsiveTimer !== undefined) clearTimeout(unresponsiveTimer)
    unresponsiveTimer = undefined
  }
  const rendererIsGone = () =>
    window.isDestroyed() || window.webContents.isDestroyed()

  window.webContents.on('unresponsive', () => {
    if (unresponsiveTimer !== undefined) return
    logger.warn('the renderer is unresponsive', {
      recoveryAfterMs: RENDERER_UNRESPONSIVE_GRACE_MS
    })
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = undefined
      if (rendererIsGone()) return
      logger.error('the renderer stayed unresponsive; recovering it', {
        afterMs: RENDERER_UNRESPONSIVE_GRACE_MS
      })
      options.onRendererUnresponsive?.(window)
    }, RENDERER_UNRESPONSIVE_GRACE_MS)
  })
  window.webContents.on('responsive', () => {
    if (unresponsiveTimer === undefined) return
    clearUnresponsiveTimer()
    logger.info('the renderer became responsive again')
  })
  window.once('closed', clearUnresponsiveTimer)
  window.webContents.on('render-process-gone', (_event, details) => {
    clearUnresponsiveTimer()
    logger.error('the renderer process is gone', {
      reason: details.reason,
      exitCode: details.exitCode
    })
    if (!rendererIsGone()) options.onRendererGone?.(window, details)
  })
  connect(window.webContents)
  await loadRenderer(window, logger)
  return window
}
