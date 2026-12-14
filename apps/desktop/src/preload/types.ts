/** The part of Electron's `ipcRenderer` this uses. */
export type PortReceiver = {
  on(
    channel: string,
    listener: (event: { readonly ports: readonly MessagePort[] }) => void
  ): unknown
}

/** The part of the page's `window` this uses. */
export type PortTarget = {
  postMessage(
    message: unknown,
    targetOrigin: string,
    transfer: Transferable[]
  ): void
}

/** The parts of Electron's `contextBridge`, `ipcRenderer` and `webUtils` the file-reference bridge uses. */
export type FileReferenceBridge = {
  readonly contextBridge: {
    exposeInMainWorld(key: string, api: unknown): void
  }
  readonly ipcRenderer: {
    invoke(channel: string, path: string): Promise<unknown>
  }
  readonly webUtils: { getPathForFile(file: never): string }
}

/** The parts of Electron's `contextBridge` and `ipcRenderer` the background-mode bridge uses. */
export type BackgroundModeBridgeDeps = {
  readonly contextBridge: {
    exposeInMainWorld(key: string, api: unknown): void
  }
  readonly ipcRenderer: {
    invoke(channel: string, value?: unknown): Promise<unknown>
  }
}

/** The parts of Electron's `contextBridge` and `ipcRenderer` the notification bridge uses. */
export type NotificationBridgeDeps = {
  readonly contextBridge: {
    exposeInMainWorld(key: string, api: unknown): void
  }
  readonly ipcRenderer: {
    invoke(channel: string, input?: unknown): Promise<unknown>
  }
}

/** The sandboxed process's narrow OS-detail surface; Electron adds `getSystemVersion`, plain Node tests need not. */
export type SystemInfoProcess = {
  readonly platform: string
  readonly getSystemVersion?: () => string
}

/** The parts of Electron's context bridge and process the system-info bridge uses. */
export type SystemInfoBridgeDeps = {
  readonly contextBridge: {
    exposeInMainWorld(key: string, api: unknown): void
  }
  readonly systemProcess: SystemInfoProcess
}
