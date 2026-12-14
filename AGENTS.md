# AGENTS.md

> A structural map of the repository for AI agents and new contributors. Keep it up to date when the structure changes.

## Project Overview

Signet is an open-source desktop tool (Windows, macOS, Linux) for installing SideStore and preloading other apps onto iOS devices, built on a pure-TypeScript engine. Details: `docs/design/overview.md`.

## Tech Stack

- **Programming language:** TypeScript 7 (strict, ESM)
- **Framework:** React 19 + HeroUI v3 + Tailwind v4 (UI); Electron 44 + electron-vite (desktop)
- **Database:** none (OS keychain via Electron `safeStorage`)
- **ORM:** none

## Project Structure

> Planned layout. Directories appear as roadmap milestones land. **Exists today:** `packages/kernel`, `packages/signer`, `packages/device`, `packages/apple`, `packages/catalog`, `packages/installer`, `packages/rpc`, `packages/ui` (palettes, top bar and sidebar shell, routes, i18n with thirty-seven languages, Engine query hooks and the device feed, Apple ID sign-in and the Accounts page, the device picker and Devices page, the install home, the install run with its questions, step details and recovery box (`state/active-run`, `state/selection`), the log viewer (`features/logs`, `state/log-view`), the Preload page with Browse apps and the Sources tab (`features/preload`, `state/preload`), the Apps page with Refresh, Update and automatic refresh (`features/apps`, `state/auto-refresh`), the Developer Portal page with the team's certificates, App IDs, app groups, registered devices and the device's profiles (`features/developer`), in small tabs shared with Preload (`components/page-tabs.tsx`), and pairing files per app (the Pairing files dialog on Apps, Save pairing file on Devices), Repair SideStore (`features/repair`), the on-device checklist (`features/devices/checklist`), the update screen and update status (`features/updates`), optional close-to-background refresh and launch at login on macOS/Windows, What's new and the changelog (`features/whats-new`), the setup guide while no Apple ID is saved and the tour of the pages (`features/guide`, `features/tour`, `state/guide`), pairing an Apple TV or Vision Pro by its code and their cards on Devices (`features/devices/pair`); runs in a browser on a fake Engine via its own Vite config), `catalog/sources.json`, `catalog/capability-baselines.json`, `apple/config.json` (the signed release-independent Apple client configuration source), `apps/desktop` (Node adapters, `createDesktopEngine`, the RPC transport and IPA resolver, maintainer probes, the Electron shell: one hardened window rendering `@signet/ui`, connected to the Engine in main over a MessagePort, and updating on launch (`main/updates`)), `fixtures/signer`, `scripts/`, `docs/releases/`, `.github/workflows/`.

```
signet/
├── packages/
│   ├── kernel/       # SignetError/ErrorCode, ports (Logger, HttpClient, SecretStore, FileSource), bytes and text utils, plist
│   ├── signer/       # Mach-O code signing (CodeDirectory, CodeResources, entitlements, CMS, fat, bundles, IPA)
│   ├── device/       # usbmux, lockdown, pairing (classic, iOS 17.4+ remote, Apple TV/Vision Pro by code), AFC, house_arrest, installation_proxy, Wi-Fi without usbmuxd (mDNS), the iOS 17.4+ device tunnel (own TCP, RSD, shims)
│   ├── apple/        # GSA auth + 2FA, anisette provider chain, developer services API
│   ├── catalog/      # release sources (GitHub API), downloads, cache, AltStore-format app sources, validated app icons
│   ├── installer/    # pipelines/flows, diagnostics, Engine facade
│   ├── rpc/          # typed Engine ⇄ UI RPC (Electron IPC), and the update channel
│   └── ui/           # shared React app (features, theme palettes, i18n)
├── apps/
│   └── desktop/      # Electron composition root + Node adapters
├── scripts/          # check-boundaries.ts (+ boundaries.config.ts edge table), check-locales.ts, check-website-catalog.ts, check-apple-config.ts
├── tooling/          # Biome GritQL lint plugins, shared Vite aliases, ESLint plugins (own package: TypeScript 6 for the parser)
├── fixtures/         # golden Apple codesign outputs for signer tests
└── docs/             # user, contributor and design documentation
```

## Key Entry Points

| File | Purpose |
|------|---------|
| `packages/installer/src/engine.ts` | The Engine facade: every capability the UI can call (`installSideStore`, `installApps`, `placePairing`, `refreshApps`, `repairSideStore`, `signIn`, `signOut`, `watchDevices`, `pairByCode` and `watchPairableDevices` for Apple TV and Vision Pro, queries such as `checkSideStore`, `deviceApps` and `installedSource`, `classify`) |
| `packages/installer/src/index.ts` | Public installer API (Engine, flows, prompts, diagnostics catalogue, pipeline runner) |
| `packages/signer/src/index.ts` | Public signer API (`inspectIpa`, `planSideloadIdentity`, `signIpa`, `signBundle`, `signBinary`, `reconcileForSideload`, plist, IPA I/O) |
| `fixtures/signer/generate.sh` | Regenerates the Apple `codesign` golden fixtures (macOS) |
| `packages/signer/scripts/compare-real-cert.ts` | Maintainer check against a real Apple Development `.p12` |
| `packages/device/src/index.ts` | Public device API (`createDeviceManager`: pairing, install, profiles, app files, checks) |
| `packages/device/src/application/device-link.ts` | The one routing point for connections and services: usbmuxd, straight over Wi-Fi, or through the device tunnel (`route: "tunnel"`, and the fallback when lockdown refuses a service) |
| `packages/device/src/infrastructure/tunnel/tcp-stack.ts` | The userspace TCP client inside the iOS 17.4+ tunnel (one packet per write, MTU cap); `tcp-connection.ts` holds one connection's state machine |
| `apps/desktop/src/main/adapters/` | Node adapters: usbmuxd transport, pinned TLS, file source, direct IPA downloads, and for Wi-Fi without usbmuxd direct TCP and the mDNS socket (`network/`) |
| `apps/desktop/scripts/device-probe.ts` | Maintainer CLI against a real device |
| `packages/apple/src/index.ts` | Public Apple API (`createAppleAccounts`: anisette, sign-in + 2FA, app tokens, saved accounts) |
| `apps/desktop/scripts/apple-probe.ts` | Maintainer CLI: sign in with real Apple IDs |
| `apps/desktop/src/main/engine.ts` | `createDesktopEngine()`: the Engine built from the Node adapters |
| `apps/desktop/scripts/install-probe.ts` | Maintainer CLI: run the install flows against a real device and Apple account |
| `catalog/sources.json` | What can be installed and where releases come from (fetched by the app from `main`) |
| `catalog/capability-baselines.json` | Reviewed capability/privacy baselines for mutable catalog channels, enforced by `catalog-audit` |
| `apple/config.json` | Strictly validated Apple endpoint/client-identity overrides; Pages signs and publishes it, and the desktop verifies the Pages workflow identity before use |
| `packages/catalog/src/index.ts` | Public catalog API (`createCatalog`: manifest, release resolution with mirrors, verified downloads) |
| `packages/rpc/src/index.ts` | Public RPC API (`createRpcServer`, `createEngineClient`, `EngineClient`, `Transport`, in-memory transport; the update channel: `serveUpdates`, `createUpdateClient`, `UpdateSource`) |
| `apps/desktop/src/main/rpc/` | Electron `MessagePortMain` transport and the IPA resolver (opaque host-issued file ids; direct URLs use the download adapter inside install runs) |
| `apps/desktop/src/main/updates/` | Updating on launch: electron-updater behind a port, the Sigstore check of every update, how this copy was installed, the update state served to the window |
| `apps/desktop/src/main/system-trust.ts` | Adds the OS's trusted certificates to Node's default at startup (company proxies, self-hosted anisette servers) |
| `packages/ui/src/features/whats-new/constants.ts` | Release notes for every version (English), shown in What's new and on the changelog page |
| `apps/desktop/src/main/index.ts` | Electron main: app lifecycle, hardening, the Engine (`createDesktopEngine`, secrets via `main/secrets.ts`), the window, close-to-background mode (`main/background/`), login items (`main/login-items/`), attention notifications (`main/notifications/`) and renderer crash recovery (`main/window-recovery/`) |
| `apps/desktop/src/main/rpc/serve-engine.ts` | Serves the Engine to the window: a fresh `MessageChannelMain` per page load, `createRpcServer` on one end, the other posted to the page |
| `apps/desktop/src/preload/forward-port.ts` | The preload's main job: forward the rpc and update ports to the page (`expose-file-references.ts` adds a dropped app archive's opaque file id; `expose-background-mode.ts` adds the boolean close-to-background preference, the bounded localized tray Open label and four-state login-item control; `expose-notifications.ts` adds fixed-kind attention notifications) |
| `apps/desktop/src/main/rpc/choose-ipas.ts` | The app-archive file dialog behind "Choose files…" on the Preload page, in the main process |
| `apps/desktop/src/main/rpc/choose-save-folder.ts` | The folder dialog behind Save signed .ipa instead (the RPC server keeps the path; the page gets an id) |
| `apps/desktop/src/renderer/engine-port.ts` | Renderer: receives the ports and wraps each in a `Transport` for `createEngineClient` and `createUpdateClient` |
| `apps/desktop/src/renderer/main.tsx` | Electron renderer: connects the `EngineClient` and the update client, then mounts `@signet/ui` with the browser services and a hash history |
| `apps/desktop/electron-builder.yml` | Installers (DMG and zip, NSIS and MSI, AppImage, deb, rpm) and the update metadata: `pnpm --filter @signet/desktop dist` |
| `.github/workflows/release.yml` | On a `v*` tag: builds the installers on all three systems and publishes the GitHub release (notes from `docs/releases/<version>.md`), and signs every published file with Sigstore |
| `apps/desktop/electron.vite.config.ts` | electron-vite builds for main, preload and renderer (`pnpm --filter @signet/desktop dev` / `build`) |
| `packages/ui/src/services/engine/fake/fake-engine.ts` | The fake Engine the browser dev host and UI tests use (`?scenario=` in dev) |
| `packages/installer/src/application/device-watch.ts` | The device feed (usbmuxd `Listen`, reconnect, fallback polling) behind `engine.watchDevices` |
| `packages/ui/src/hooks/queries/` | TanStack Query hooks for every Engine query, the query client defaults and the device feed; keys in `query-keys.ts` |
| `packages/ui/src/App.tsx` | UI root that every host mounts: providers (services, query, language, theme) + router with the shell |
| `packages/ui/src/locales/en.json` | English UI strings, the source of truth for every translation (`status.json` lists languages and drafts) |
| `packages/ui/src/i18n/` | i18next setup, typed keys, language matching and store, on-demand locale loading (`prepareLanguage`), pseudo-locale, `Intl` formatters |
| `packages/ui/src/screens.browser.test.tsx` | Clipped-text, text-overflow and WCAG 2.2 AA tests of the main screens (`src/__tests__/screen-table.ts`) in a real Chromium (`pnpm test:browser`); no reference images |
| `packages/ui/scripts/website-screenshots.sh` | Takes the website's screenshots in Playwright's Docker image (`pnpm --filter @signet/ui screenshots`), into the git-ignored `packages/ui/website-screenshots/` |
| `packages/ui/src/main.tsx` | Browser entry for the UI (`pnpm --filter @signet/ui dev` / `build`) |
| `pnpm-workspace.yaml` / `turbo.json` | Workspace and task graph |
| `packages/kernel/src/index.ts` | SignetError/ErrorCode, ports, logger, byte utilities |
| `scripts/check-boundaries.ts` | Architecture dependency-rule checker |
| `biome.json` / `eslint.config.js` | Code style: Biome formats and lints; ESLint adds blank lines, the SonarJS rules and the `@signet/structure` file-structure rules (`tooling/eslint/structure.js`) |
| `scripts/check-locales.ts` | Locale checker: keys, ICU syntax and placeholders vs `en.json`, completion per language |
| `.github/workflows/ci.yml` | Lint, typecheck, boundaries, locales and tests on Linux, Windows and macOS |

## Documentation

| Document | Path | Description |
|----------|------|-------------|
| README | README.md | Project landing page |
| Installing | docs/installing.md | Download, requirements per OS, first run |
| Getting Started | docs/getting-started.md | Status, requirements, dev setup |
| Architecture | docs/architecture.md | Packages, ports & adapters, dependency rules |
| Code Signing | docs/signing.md | How signing works and how it is verified |
| Device | docs/device.md | usbmuxd per OS, pairing, services, device errors |
| Apple Account | docs/apple-account.md | Sign-in, anisette, 2FA, saved accounts, errors |
| User Interface | docs/ui.md | Running in a browser, folder structure, UiServices, palettes and themes, shell, translations and RTL, styling rules |
| Install Flows | docs/install-flows.md | installSideStore, installApps, placePairing: steps, prompts, free-app limit, recovery, install-probe |
| Engine RPC | docs/rpc.md | Engine ⇄ UI message protocol, run streaming, checkpoints, error transport, Electron adapter |
| Roadmap | docs/roadmap.md | Phases with links to plans |
| Contributing | docs/contributing.md | PR rules, conventions, clean-room policy |
| Translations | docs/translations.md | What is translated, how a language is added and shipped |
| Code of Conduct | docs/CODE_OF_CONDUCT.md | Contributor Covenant 2.1 |
| Security Policy | docs/SECURITY.md | Private vulnerability reporting |
| Security review | docs/security-review.md | Maintainer review of controls, residual risks, and release routine |
| Privacy | docs/privacy.md | Local data, network services, and no-telemetry policy |
| Code signing policy | docs/code-signing-policy.md | What each release signature proves and who approves releases |
| Validation | docs/validation.md | Real-device validation matrix and reporting rules |
| Signer format spec | docs/design/signer-spec.md | Byte-level iOS code-signing reference |

## Design documents

| File | Purpose |
|------|---------|
| AGENTS.md | This file: a structural map |
| docs/design/overview.md | Project specification and tech stack |
| docs/design/architecture.md | Architecture decisions and dependency rules |
| docs/design/roadmap.md | Milestones |
| docs/design/conventions.md | Coding conventions |
| docs/design/failure-catalogue.md | What breaks sideloading installers in practice, and how Signet handles each failure |
| docs/design/js-libs.md | Library research for the pure-TypeScript re-signer (versions, licenses, benchmarks) |
| docs/design/windows-distribution.md | Why direct signed installers are the primary Windows channel, and the signing options |

## Agent Rules

- Respect the dependency rules in `docs/design/architecture.md`. `packages/*` must stay platform-free.

