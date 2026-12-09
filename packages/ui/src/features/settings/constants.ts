/** Settings' tabs, in order. */
export const settingsTabs = ['general', 'anisette', 'about'] as const

export const settingsTabLabelKeys = {
  general: 'settings.tabs.general',
  anisette: 'settings.tabs.anisette',
  about: 'settings.tabs.about'
} as const

/** Public documents the About tab opens, in the user's browser. */
export const aboutLinks = [
  {
    id: 'source',
    url: 'https://github.com/praveetgupta/signet/tree/main'
  },
  {
    id: 'license',
    url: 'https://github.com/praveetgupta/signet/blob/main/LICENSE'
  },
  {
    id: 'notice',
    url: 'https://github.com/praveetgupta/signet/blob/main/NOTICE'
  },
  {
    id: 'privacy',
    url: 'https://github.com/praveetgupta/signet/blob/main/docs/privacy.md'
  },
  {
    id: 'security',
    url: 'https://github.com/praveetgupta/signet/blob/main/docs/security-review.md'
  },
  {
    id: 'validation',
    url: 'https://github.com/praveetgupta/signet/blob/main/docs/validation.md'
  },
  {
    id: 'signing',
    url: 'https://github.com/praveetgupta/signet/blob/main/docs/code-signing-policy.md'
  }
] as const
