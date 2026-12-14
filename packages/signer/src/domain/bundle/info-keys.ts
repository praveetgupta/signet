// Info.plist keys the signer reads or rewrites (Apple's names, plus the sideloading convention's).

export const CF_BUNDLE_IDENTIFIER = 'CFBundleIdentifier'
export const CF_BUNDLE_EXECUTABLE = 'CFBundleExecutable'
export const CF_BUNDLE_NAME = 'CFBundleName'
export const CF_BUNDLE_DISPLAY_NAME = 'CFBundleDisplayName'
export const CF_BUNDLE_SHORT_VERSION = 'CFBundleShortVersionString'
export const MINIMUM_OS_VERSION = 'MinimumOSVersion'
/** The device families an app runs on natively: an integer or an array of them. */
export const UI_DEVICE_FAMILY = 'UIDeviceFamily'
export const WK_COMPANION_APP_BUNDLE_IDENTIFIER =
  'WKCompanionAppBundleIdentifier'
export const NS_EXTENSION = 'NSExtension'
export const NS_EXTENSION_ATTRIBUTES = 'NSExtensionAttributes'
export const NS_EXTENSION_POINT_IDENTIFIER = 'NSExtensionPointIdentifier'
export const WK_APP_BUNDLE_IDENTIFIER = 'WKAppBundleIdentifier'
export const NS_EXTENSION_FILE_PROVIDER_DOCUMENT_GROUP =
  'NSExtensionFileProviderDocumentGroup'
export const BG_TASK_SCHEDULER_PERMITTED_IDENTIFIERS =
  'BGTaskSchedulerPermittedIdentifiers'
/** App groups assigned to a sideloaded app, listed in the app and every extension for runtime lookup. */
export const ALT_APP_GROUPS = 'ALTAppGroups'
/** AltKit's target-device UDID key; installers replace an existing value with the device being installed to. */
export const ALT_DEVICE_ID = 'ALTDeviceID'
/** AltKit's preferred-server key; Signet uses an empty value as a no-preference marker, never a fabricated identity. */
export const ALT_SERVER_ID = 'ALTServerID'
