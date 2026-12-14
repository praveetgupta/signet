// Entitlement keys and identifier conventions used when re-provisioning an app (signer-spec §8.2).

export const APPLICATION_IDENTIFIER = 'application-identifier'
export const TEAM_IDENTIFIER = 'com.apple.developer.team-identifier'
export const KEYCHAIN_ACCESS_GROUPS = 'keychain-access-groups'
export const APPLICATION_GROUPS = 'com.apple.security.application-groups'
/** Process memory entitlement some emulator/virtual-machine apps need for acceptable performance. */
export const INCREASED_MEMORY_LIMIT =
  'com.apple.developer.kernel.increased-memory-limit'
/** Additional debugging memory entitlement some development-signed emulator apps declare. */
export const INCREASED_DEBUGGING_MEMORY_LIMIT =
  'com.apple.developer.kernel.increased-debugging-memory-limit'
/** Sustainable-performance entitlement some emulator and game apps declare. */
export const SUSTAINED_EXECUTION = 'com.apple.developer.sustained-execution'
/** Group Activities entitlement for apps implementing shared group experiences. */
export const GROUP_ACTIVITIES = 'com.apple.developer.group-session'

/** An Apple team id: ten capital letters or digits, then the dot that starts an identifier suffix. */
export const TEAM_ID_PREFIX = /^([A-Z0-9]{10})\./

/** Xcode build variable for `<TEAMID>.`, sometimes left unexpanded in shipped entitlements. */
export const APP_IDENTIFIER_PREFIX_VARIABLE = '$(AppIdentifierPrefix)'
/** App group identifiers are `group.<reverse-DNS>`. */
export const APP_GROUP_PREFIX = 'group.'
/** A trailing `*` in a profile entitlement covers every identifier with that prefix. */
export const WILDCARD = '*'
