// Browser entry (`pnpm --filter @signet/ui dev` and `build`): browser services with the fake Engine over the
// rpc memory transport, then the language, then <App/>. In development `?scenario=<id>` picks what the fake
// Engine plays (fake-scenarios.ts), `?update=<phase>` shows the update screen (fake-updates.ts), and
// `?background=1` demonstrates the desktop background-mode card. The production website demo accepts only its
// curated scenarios, with nothing to update and no host background mode.
import '@ui/styles.css'

import { createBrowserHistory, createHashHistory } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import type { LogLevel } from '@signet/kernel'
import { App } from '@ui/App.tsx'
import { prepareLanguage } from '@ui/i18n/setup/prepare-language.ts'
import { createBrowserServices } from '@ui/services/browser-services.ts'
import { createFakeEngineClient } from '@ui/services/engine/fake/fake-engine-client.ts'
import {
  demoScenarioFromSearch,
  scenarioFromSearch
} from '@ui/services/engine/fake/fake-scenarios.ts'
import { fakeBackgroundModeFromSearch } from '@ui/services/system/fake-background-mode.ts'
import { updatesFromSearch } from '@ui/services/updates/fake-updates.ts'

const ROOT_ELEMENT_ID = 'root'
/** Verbose while developing, quieter in a production build. */
const LOG_LEVEL: LogLevel = import.meta.env.DEV ? 'debug' : 'info'
const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? 'dev'

// Static hosting needs hash routes, but development keeps ordinary deep links such as `/preload?scenario=retry`.
const history = import.meta.env.PROD
  ? createHashHistory()
  : createBrowserHistory()
const container = document.getElementById(ROOT_ELEMENT_ID)
if (!container) throw new Error(`missing #${ROOT_ELEMENT_ID} in index.html`)

const scenario = import.meta.env.DEV
  ? scenarioFromSearch(window.location.search)
  : demoScenarioFromSearch(window.location.search)

const devBackgroundMode = import.meta.env.DEV
  ? fakeBackgroundModeFromSearch(window.location.search)
  : undefined
const services = createBrowserServices(window, {
  logLevel: LOG_LEVEL,
  engine: (logger) => createFakeEngineClient({ scenario, logger }),
  appVersion: APP_VERSION,
  ...(import.meta.env.DEV
    ? { updates: updatesFromSearch(window.location.search) }
    : {}),
  ...(devBackgroundMode ? { backgroundMode: devBackgroundMode } : {})
})

// The language's messages load before the first render, so English never flashes. Hash routes work from any
// static subdirectory, which the production website demo needs.
void prepareLanguage(services).then((language) =>
  createRoot(container).render(
    <StrictMode>
      <App services={services} language={language} history={history} />
    </StrictMode>
  )
)
