// Composition root for the Engine: the Node adapters wired into every context, then into the installer.
import { join } from 'node:path'

import { createDirectDownloader } from '@desktop/main/adapters/direct-download.ts'
import { createFileDownloadStore } from '@desktop/main/adapters/file-download-store.ts'
import { createFileKeptIpaStore } from '@desktop/main/adapters/file-kept-ipa-store.ts'
import { createFileScratchStore } from '@desktop/main/adapters/file-scratch-store.ts'
import { createFileSecretStore } from '@desktop/main/adapters/file-secret-store.ts'
import { createFileSignedIpaFolder } from '@desktop/main/adapters/file-signed-ipa-folder.ts'
import { createNodeHttpClient } from '@desktop/main/adapters/http-client.ts'
import { createNodeHasher } from '@desktop/main/adapters/node-hasher.ts'
import { createNodeUsbmuxTransport } from '@desktop/main/adapters/usbmux-transport.ts'
import { createWebSocketFactory } from '@desktop/main/adapters/web-socket.ts'
import type { DesktopEngine } from '@desktop/main/types.ts'
import { type AppleConfigOverrides, createAppleAccounts } from '@signet/apple'
import { createCatalog, type DownloadStore } from '@signet/catalog'
import { createDeviceManager } from '@signet/device'
import { createDefaultSigner, createEngine } from '@signet/installer'
import { type Logger, type SecretStore, silentLogger } from '@signet/kernel'

export type DesktopEngineOptions = {
  /** Accounts, sessions, certificates and their keys, pair records the OS would not keep. */
  readonly secrets: SecretStore
  /** Downloads go to `<dataDir>/downloads`, signed IPAs wait in `<dataDir>/scratch`, app sources in `<dataDir>/sources.json`, installed apps in `<dataDir>/installed.json` with their IPAs in
   * `<dataDir>/kept`. */
  readonly dataDir: string
  /** Shared with direct URL downloads when the desktop composition root bounds the cache. */
  readonly downloadStore?: DownloadStore
  /** Signed remote Apple client configuration, when a verified copy is available. */
  readonly appleConfig?: AppleConfigOverrides
  readonly logger?: Logger
}

export const createDesktopEngine = ({
  secrets,
  dataDir,
  downloadStore,
  appleConfig,
  logger = silentLogger
}: DesktopEngineOptions): DesktopEngine => {
  // Apple/anisette use the public-IP DNS filter for public-looking hosts, but explicit local anisette servers
  // (IP literals, `.local` or intranet names) remain reachable.
  const http = createNodeHttpClient({ publicOnly: 'public-hosts' })
  // Catalog and renderer-supplied download links are public-only even after DNS resolution.
  const publicHttp = createNodeHttpClient({ publicOnly: true })
  const store =
    downloadStore ?? createFileDownloadStore(join(dataDir, 'downloads'))
  const scratch = createFileScratchStore(join(dataDir, 'scratch'))

  const apple = createAppleAccounts({
    http,
    webSocket: createWebSocketFactory(),
    secrets,
    ...(appleConfig ? { config: appleConfig } : {}),
    logger
  })

  const engine = createEngine({
    devices: createDeviceManager({
      transport: createNodeUsbmuxTransport(),
      secrets,
      logger
    }),
    apple,
    catalog: createCatalog({
      http: publicHttp,
      store,
      // App sources aren't secret: the same 0600 key/value file the anisette identity uses, a file of their own.
      sourceStore: createFileSecretStore(join(dataDir, 'sources.json')),
      logger
    }),
    secrets,
    scratch,
    // What was installed on each device (not secret), and each app's original IPA, for Refresh.
    installed: createFileSecretStore(join(dataDir, 'installed.json')),
    kept: createFileKeptIpaStore(join(dataDir, 'kept')),
    // Save signed .ipa instead: into the folder the user picked in the dialog.
    signedIpaFolder: createFileSignedIpaFolder(),
    directDownloads: createDirectDownloader({ http: publicHttp, store }),
    signer: createDefaultSigner(logger, createNodeHasher(), scratch),
    logger
  }) as DesktopEngine
  Object.defineProperty(engine, 'updateAppleConfig', {
    value: apple.updateConfig
  })

  return engine
}
