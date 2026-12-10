// Preload: the only bridge between the sandboxed renderer and the main process. It forwards the rpc and update
// MessagePorts to the page and exposes two small surfaces: the opaque id of a dropped .ipa file and the
// background-mode preference. The page gets neither ipcRenderer nor Node.
import { contextBridge, ipcRenderer, webUtils } from 'electron'

import { exposeBackgroundMode } from '@desktop/preload/expose-background-mode.ts'
import { exposeFileReferences } from '@desktop/preload/expose-file-references.ts'
import { forwardPorts } from '@desktop/preload/forward-port.ts'
import type { FileReferenceBridge, PortTarget } from '@desktop/preload/types.ts'
import { RPC_PORT_CHANNEL } from '@desktop/shared/rpc-channel.ts'
import { UPDATES_PORT_CHANNEL } from '@desktop/shared/updates-channel.ts'

// The preload's global is the page's window (its isolated world); the desktop tsconfig has no DOM types.
forwardPorts(ipcRenderer, globalThis as unknown as PortTarget, [
  RPC_PORT_CHANNEL,
  UPDATES_PORT_CHANNEL
])
exposeFileReferences({
  contextBridge,
  ipcRenderer,
  webUtils: webUtils as FileReferenceBridge['webUtils']
})
exposeBackgroundMode({ contextBridge, ipcRenderer })
