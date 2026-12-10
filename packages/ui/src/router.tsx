import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect
} from '@tanstack/react-router'
import type { ComponentType } from 'react'

import { compact } from '@signet/kernel'
import { DeviceFeed } from '@ui/components/device-feed.tsx'
import { AppShell } from '@ui/components/shell/app-shell.tsx'
import { MAIN_CONTENT_ID } from '@ui/components/shell/constants.ts'
import { AccountsPage } from '@ui/features/accounts/accounts-page.tsx'
import { AppsPage } from '@ui/features/apps/apps-page.tsx'
import { DeveloperPage } from '@ui/features/developer/developer-page.tsx'
import { DevicesPage } from '@ui/features/devices/devices-page.tsx'
import { InstallPage } from '@ui/features/install/install-page.tsx'
import { LogsPage } from '@ui/features/logs/logs-page.tsx'
import { PreloadPage } from '@ui/features/preload/preload-page.tsx'
import { REPAIR_PATH } from '@ui/features/repair/constants.ts'
import { RepairPage } from '@ui/features/repair/repair-page.tsx'
import { SettingsPage } from '@ui/features/settings/settings-page.tsx'
import { UpdateGate } from '@ui/features/updates/components/update-gate.tsx'
import { WHATS_NEW_PATH } from '@ui/features/whats-new/constants.ts'
import { WhatsNewPage } from '@ui/features/whats-new/whats-new-page.tsx'
import { homePath, sections } from '@ui/sections.ts'
import type { AppRouter, AppRouterOptions, SectionId } from '@ui/types.ts'

const sectionPages = {
  install: InstallPage,
  preload: PreloadPage,
  apps: AppsPage,
  devices: DevicesPage,
  accounts: AccountsPage,
  developer: DeveloperPage,
  logs: LogsPage,
  settings: SettingsPage
} as const satisfies Readonly<Record<SectionId, ComponentType>>

const rootRoute = createRootRoute({
  component: () => (
    <UpdateGate>
      {/* Behind the gate: on launch only the update check runs, then the devices, accounts and the rest. */}
      <DeviceFeed />
      <AppShell>
        <Outlet />
      </AppShell>
    </UpdateGate>
  )
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: homePath })
  }
})

const sectionRoutes = sections.map((section) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: section.path,
    component: sectionPages[section.id]
  })
)

// Repair SideStore: under Install (whose sidebar link stays highlighted), not a section of its own.
const repairRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: REPAIR_PATH,
  component: RepairPage
})

// The changelog: from the foot of the sidebar and from What's new.
const whatsNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: WHATS_NEW_PATH,
  component: WhatsNewPage
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  ...sectionRoutes,
  repairRoute,
  whatsNewRoute
])

/** Code-based routes: `/` redirects home, one route per sidebar section, all inside the shell. */
export const createAppRouter = ({ logger, history }: AppRouterOptions) => {
  const router = createRouter(
    compact({
      routeTree,
      history,
      // The page scrolls inside `main`, not the window; restore it per page but start each new page at its top.
      scrollRestoration: true,
      scrollToTopSelectors: [`#${MAIN_CONTENT_ID}`]
    })
  )
  const log = logger.child({ scope: 'router' })
  router.subscribe('onResolved', ({ fromLocation, toLocation }) =>
    log.debug(
      'navigated',
      compact({ from: fromLocation?.pathname, to: toLocation.pathname })
    )
  )
  return router
}

declare module '@tanstack/react-router' {
  // biome-ignore lint/style/useConsistentTypeDefinitions: module augmentation merges into an interface, so it must stay one
  interface Register {
    router: AppRouter
  }
}
