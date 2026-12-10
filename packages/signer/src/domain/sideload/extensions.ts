// Which nested bundles can be left out without breaking the main app.

import type { BundleKind } from '@signer/domain/bundle/types.ts'

/**
 * True for an `.appex` outside a nested `.app`. Those are the phone app's optional plug-ins (widgets, share and
 * notification extensions, …). A Watch app's extension lives inside its `.app` and is required there, so removing
 * extensions never strips it while the Watch app itself is kept.
 */
export const isOptionalExtensionPath = (path: string): boolean =>
  path.endsWith('.appex') &&
  !path
    .split('/')
    .slice(0, -1)
    .some((part) => part.endsWith('.app'))

export const isOptionalExtension = (bundle: {
  readonly kind: BundleKind
  readonly path: string
}): boolean => bundle.kind === 'appex' && isOptionalExtensionPath(bundle.path)
