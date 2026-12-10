// What the user can do about a failure, as stable ids. The UI turns each into a button or an instruction.
export const RecoveryAction = {
  Retry: 'retry',
  WaitAndRetry: 'wait-and-retry',
  CheckNetwork: 'check-network',
  CheckClock: 'check-clock',
  ChangeAnisetteServer: 'change-anisette-server',
  ReEnterPassword: 're-enter-password',
  ReEnterCode: 're-enter-code',
  UseTrustedDevice: 'use-trusted-device',
  SignInAgain: 'sign-in-again',
  SignInOnAppleDevice: 'sign-in-on-apple-device',
  SwitchAccount: 'switch-account',
  VerifyEmail: 'verify-email',
  AcceptAgreement: 'accept-agreement',
  ChooseTeam: 'choose-team',
  RevokeCertificate: 'revoke-certificate',
  WaitForAppIdSlot: 'wait-for-app-id-slot',
  /** Apple's App ID count was negative: ask Apple to create them anyway (shown only then). */
  TryAnyway: 'try-anyway',
  ChooseAppToRemove: 'choose-app-to-remove',
  UnlockDevice: 'unlock-device',
  EnableDeveloperMode: 'enable-developer-mode',
  TrustComputer: 'trust-computer',
  ReconnectDevice: 'reconnect-device',
  PairAgain: 'pair-again',
  SetPasscode: 'set-passcode',
  InstallDeviceSupport: 'install-device-support',
  /** macOS: allow Signet to find devices on the local network (Privacy & Security › Local Network). */
  AllowLocalNetwork: 'allow-local-network',
  ReinstallApp: 'reinstall-app',
  ChooseAnotherIpa: 'choose-another-ipa',
  /** The install list itself has conflicting choices; editing it is the fix. */
  EditApps: 'edit-apps',
  ChooseAnotherChannel: 'choose-another-channel',
  ImportIpa: 'import-ipa',
  UpdateSignet: 'update-signet',
  ReportIssue: 'report-issue'
} as const

export type RecoveryAction =
  (typeof RecoveryAction)[keyof typeof RecoveryAction]
