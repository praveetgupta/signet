/**
 * Catalog apps that get this computer's pairing file once installed, and their pairing-app entry: SideStore, the
 * SideStore inside LiveContainer, or a remote-only/merged pairing such as StikDebug, Playport's JIT helper, Feather,
 * Reynard or LinuxRunner. Installed from the Preload page they get it too, as from the Install page.
 */
export const CATALOG_PAIRING_APPS: Readonly<Record<string, string>> = {
  sidestore: 'sidestore',
  'livecontainer-sidestore': 'livecontainer',
  playport: 'playport',
  stikdebug: 'stikdebug',
  feather: 'feather',
  reynard: 'reynard',
  linuxrunner: 'linuxrunner'
}

/** SideStore itself, alone or inside LiveContainer, as a catalog id.
 * Refresh treats these specially because SideStore shows the expiry of the profile inside its own files.
 */
export const CATALOG_SIDESTORE_APPS: ReadonlySet<string> = new Set([
  'sidestore',
  'livecontainer-sidestore'
])
