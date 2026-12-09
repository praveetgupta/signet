/**
 * The only pages the UI may open, in the user's default browser: a new Signet issue (Report the problem),
 * Signet's releases and public source/trust documents (About, or an update to download by hand), Apple's account
 * and developer pages (fixes such as verifying the email or accepting the agreement) and Apple Devices in the
 * Microsoft Store (the setup guide's fix for Windows). Each entry is an origin and the path the page must start with.
 */
export const allowedExternalLinks = [
  { origin: 'https://github.com', path: '/praveetgupta/signet/issues/new' },
  { origin: 'https://github.com', path: '/praveetgupta/signet/releases' },
  { origin: 'https://github.com', path: '/praveetgupta/signet/tree/main' },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/LICENSE'
  },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/NOTICE'
  },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/docs/privacy.md'
  },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/docs/security-review.md'
  },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/docs/validation.md'
  },
  {
    origin: 'https://github.com',
    path: '/praveetgupta/signet/blob/main/docs/code-signing-policy.md'
  },
  { origin: 'https://account.apple.com', path: '/' },
  { origin: 'https://developer.apple.com', path: '/account' },
  { origin: 'https://apps.microsoft.com', path: '/detail/9np83lwlpz9k' }
] as const

/** System settings pages the UI may open, by their exact URL: macOS Privacy & Security › Local Network. */
export const allowedSettingsLinks: ReadonlySet<string> = new Set([
  'x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork'
])

/**
 * The only permission the UI gets: writing text to the clipboard (Copy diagnostics, copying an Apple link).
 * Camera, microphone, notifications and every other request are refused.
 */
export const allowedPermissions: ReadonlySet<string> = new Set([
  'clipboard-sanitized-write'
])
