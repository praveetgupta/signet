// Electron renderer: a sandboxed browser context. It waits for the rpc and update MessagePorts the preload forwards,
// connects an EngineClient to the Engine in the main process and follows the updater over them, then mounts the UI
// with the browser services.
import '@signet/ui/styles.css'

import { createHashHistory } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import {
  messagePortTransport,
  receiveEnginePort,
  receivePort
} from '@desktop/renderer/engine-port.ts'
import { hostServiceAddons } from '@desktop/renderer/host-bridges.ts'
import { syncTrayOpenLabel } from '@desktop/renderer/tray-language.ts'
import { UPDATES_PORT_CHANNEL } from '@desktop/shared/updates-channel.ts'
import type { LogLevel } from '@signet/kernel'
import { createEngineClient, createUpdateClient } from '@signet/rpc'
import { App, createBrowserServices, prepareLanguage } from '@signet/ui'

const ROOT_ELEMENT_ID = 'root'
/** Verbose while developing, quieter in a production build. */
const LOG_LEVEL: LogLevel = import.meta.env.DEV ? 'debug' : 'info'
const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? 'dev'

const container = document.getElementById(ROOT_ELEMENT_ID)
if (!container) throw new Error(`missing #${ROOT_ELEMENT_ID} in index.html`)

const mount = async () => {
  // Both listen before either port arrives: main posts them together.
  const [port, updatesPort] = await Promise.all([
    receiveEnginePort(window),
    receivePort(window, UPDATES_PORT_CHANNEL)
  ])
  const services = createBrowserServices(window, {
    logLevel: LOG_LEVEL,
    engine: (logger) =>
      createEngineClient(messagePortTransport(port), { logger }),
    updates: createUpdateClient(messagePortTransport(updatesPort)),
    appVersion: APP_VERSION,
    ...hostServiceAddons(window)
  })
  // The language's messages load before the first render, so English never flashes.
  const language = await prepareLanguage(services)
  syncTrayOpenLabel(services, language)
  // A build is loaded from file://, where only the hash can carry the route.
  createRoot(container).render(
    <StrictMode>
      <App
        services={services}
        language={language}
        history={createHashHistory()}
      />
    </StrictMode>
  )
}

void mount()
