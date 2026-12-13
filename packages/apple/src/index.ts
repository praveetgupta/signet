// Public API of @signet/apple: Apple ID sign-in (SRP + 2FA), anisette with failover, app tokens, saved accounts.
export type {
  AnisetteChoice,
  AnisetteOverview,
  AnisetteServerEntry,
  AnisetteServerInput,
  AnisetteServerSource,
  AnisetteServerTest
} from '@apple/application/anisette/types.ts'
export { createAppleAccounts } from '@apple/application/apple-accounts.ts'
export type {
  BundleRequest,
  CertificateIdentity,
  DeveloperServices,
  EnsureCertificateOptions,
  ProvisionProgress,
  ProvisionRequest,
  ProvisionResult,
  ProvisionTask
} from '@apple/application/developer.ts'
export { assertPreflight } from '@apple/application/preflight.ts'
export type {
  TrustedPhone,
  TwoFactorMethod,
  TwoFactorMethods
} from '@apple/application/two-factor.ts'
export type {
  AccountHealth,
  AccountStore,
  AnisetteService,
  AppleAccounts,
  AppleAccountsOptions,
  PreflightReport,
  ResumeOptions,
  ResumeResult,
  SavedAccount,
  SaveOptions,
  ServerHealth,
  SignInInput,
  SignInResult,
  TwoFactorChallenge
} from '@apple/application/types.ts'
export { resolveAppleDeps } from '@apple/deps.ts'
export { validateServerUrl } from '@apple/domain/anisette.ts'
export {
  DEFAULT_APPLE_CONFIG,
  resolveAppleConfig
} from '@apple/domain/config.ts'
export { DeveloperCode, GsaCode } from '@apple/domain/constants.ts'
export {
  APP_GROUPS_FEATURE,
  developerErrorCode,
  normalizeAppIdName,
  planAppIds
} from '@apple/domain/developer.ts'
export { gsaErrorCode } from '@apple/domain/gsa-status.ts'
export type {
  WebSocketFactory,
  WebSocketLike
} from '@apple/domain/ports/types.ts'
export {
  REMOTE_APPLE_CONFIG_MAX_BYTES,
  REMOTE_APPLE_CONFIG_SCHEMA,
  validateRemoteAppleConfig
} from '@apple/domain/remote-config.ts'
export { normalizeAppleId } from '@apple/domain/session.ts'
export type {
  AnisetteData,
  AnisetteServer,
  AppGroup,
  AppId,
  AppIdPlan,
  AppIdQuota,
  AppleConfig,
  AppleConfigOverrides,
  AppleSession,
  AppToken,
  CapabilityRequest,
  ClientIdentity,
  DevelopmentCertificate,
  DevicePlatform,
  ProvisioningProfile,
  RegisteredDevice,
  RemoteAppleConfig,
  RemoteAppleConfigValidation,
  Team
} from '@apple/domain/types.ts'
export type { AppleDeps, AppleDepsInput } from '@apple/types.ts'
