const SIDESTORE_BUNDLE_ID = 'com.SideStore.SideStore'

type SideStoreCandidate = {
  readonly bundleId: string
  readonly marker?: { readonly originalBundleId: string } | undefined
  readonly record?: { readonly originalBundleId: string } | undefined
}

/** SideStore however its final bundle ID was customized: its stock identity, or Signet's marker/record. */
export const isSideStore = (app: SideStoreCandidate): boolean =>
  app.bundleId === SIDESTORE_BUNDLE_ID ||
  app.bundleId.startsWith(`${SIDESTORE_BUNDLE_ID}.`) ||
  app.marker?.originalBundleId === SIDESTORE_BUNDLE_ID ||
  app.record?.originalBundleId === SIDESTORE_BUNDLE_ID
