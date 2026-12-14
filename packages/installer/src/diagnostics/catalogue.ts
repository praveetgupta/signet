// Every ErrorCode and what the user can do about it, first choice first (docs/design/failure-catalogue.md). The
// `satisfies` clause makes a new ErrorCode without an entry a type error.
import { RecoveryAction as R } from '@installer/diagnostics/recovery.ts'
import type { ErrorCode } from '@signet/kernel'

const REPORT = [R.Retry, R.ReportIssue] as const
const DEVICE_LINK = [R.ReconnectDevice, R.Retry] as const

export const RECOVERY_CATALOGUE = {
  // device
  'device.locked': [R.UnlockDevice, R.Retry],
  'device.developer_mode_off': [R.EnableDeveloperMode, R.Retry],
  'device.not_paired': [R.TrustComputer, R.Retry],
  'device.usbmuxd_unavailable': [R.InstallDeviceSupport, R.Retry],
  'device.not_found': DEVICE_LINK,
  'device.disconnected': DEVICE_LINK,
  'device.pairing_pending': [R.TrustComputer, R.Retry],
  'device.pairing_denied': [R.PairAgain, R.TrustComputer],
  'device.invalid_pair_record': [R.PairAgain, R.Retry],
  'device.service_unavailable': [R.UnlockDevice, R.ReconnectDevice, R.Retry],
  'device.protocol_error': [R.ReconnectDevice, R.UpdateSignet, R.ReportIssue],
  'device.install_failed': [R.Retry, R.ReinstallApp, R.ReportIssue],
  'device.afc_error': [R.UnlockDevice, R.Retry],
  'device.timeout': [R.UnlockDevice, R.ReconnectDevice, R.Retry],
  'device.passcode_required': [R.SetPasscode, R.Retry],
  'device.free_app_limit': [R.ChooseAppToRemove, R.Retry],
  // Apple blocked this Apple ID's team on the device; retrying with it only burns App IDs and certificates.
  'device.profile_banned': [R.SwitchAccount],
  'device.identity_invalid': [
    R.CheckClock,
    R.RevokeCertificate,
    R.SwitchAccount
  ],
  'device.profile_not_found': [R.Retry, R.ReinstallApp],
  'device.pairing_path_invalid': [R.Retry],
  // A cable still works while Wi-Fi is refused.
  'device.local_network_denied': [R.AllowLocalNetwork, R.ReconnectDevice],
  'device.tunnel_unavailable': DEVICE_LINK,
  'device.remote_pairing_unavailable': [
    R.ReconnectDevice,
    R.UnlockDevice,
    R.Retry
  ],
  // An Apple TV or Vision Pro paired by code: each try is a new code on its screen.
  'device.pairing_code_wrong': [R.ReEnterCode, R.Retry],
  'device.pairing_backoff': [R.WaitAndRetry],
  'device.pairing_screen_closed': [R.Retry],

  // apple
  'apple.anisette_unavailable': [
    R.ChangeAnisetteServer,
    R.CheckNetwork,
    R.Retry
  ],
  'apple.anisette_not_provisioned': [R.ChangeAnisetteServer, R.Retry],
  'apple.anisette_server_invalid': [R.ChangeAnisetteServer],
  'apple.anisette_server_exists': [R.ChangeAnisetteServer],
  'apple.app_id_quota': [R.WaitForAppIdSlot, R.TryAnyway, R.SwitchAccount],
  'apple.certificate_limit': [R.RevokeCertificate, R.SwitchAccount],
  'apple.certificate_not_on_team': [R.Retry],
  'apple.invalid_credentials': [R.ReEnterPassword],
  'apple.account_locked': [R.SignInOnAppleDevice, R.SwitchAccount],
  'apple.account_refused': [
    R.WaitAndRetry,
    R.SignInOnAppleDevice,
    R.SwitchAccount
  ],
  'apple.client_rejected': [R.ChangeAnisetteServer, R.WaitAndRetry],
  'apple.rate_limited': [R.WaitAndRetry],
  'apple.service_unavailable': [R.WaitAndRetry, R.CheckNetwork],
  'apple.two_factor_required': [R.ReEnterCode],
  'apple.two_factor_invalid_code': [R.ReEnterCode],
  'apple.two_factor_unsupported': [R.SwitchAccount],
  'apple.sms_unavailable': [R.UseTrustedDevice, R.SwitchAccount],
  'apple.clock_skew': [R.CheckClock, R.Retry],
  'apple.protocol_error': [R.UpdateSignet, R.ReportIssue],
  'apple.session_expired': [R.SignInAgain, R.CheckClock],
  'apple.account_not_found': [R.SignInAgain],
  'apple.not_eligible': [R.SwitchAccount],
  'apple.email_unverified': [R.VerifyEmail, R.Retry],
  'apple.team_agreement': [R.AcceptAgreement, R.ChooseTeam],
  'apple.no_teams': [R.AcceptAgreement, R.SwitchAccount],
  'apple.device_limit': [R.ChooseTeam, R.SwitchAccount],
  'apple.app_id_unavailable': [R.ChooseTeam, R.SwitchAccount],
  'apple.invalid_app_id_name': [R.UpdateSignet, R.ReportIssue],
  'apple.certificate_not_revocable': [R.RevokeCertificate],
  'apple.no_devices_for_profile': [R.WaitAndRetry],
  'apple.developer_request_failed': REPORT,

  // catalog
  'catalog.source_gone': [R.ChooseAnotherChannel, R.ImportIpa, R.UpdateSignet],
  'catalog.unavailable': [R.CheckNetwork, R.Retry],
  'catalog.download_failed': [R.CheckNetwork, R.Retry],
  'catalog.checksum_mismatch': [R.Retry, R.ChooseAnotherChannel, R.ReportIssue],
  'catalog.checksum_missing': [R.ChooseAnotherChannel, R.ImportIpa],
  'catalog.rate_limited': [R.WaitAndRetry],
  'catalog.app_source_unreachable': [R.CheckNetwork, R.Retry],
  // Shown in Add source, not after a run: the way around a source is adding its app's .ipa by hand.
  'catalog.app_source_invalid': [R.ImportIpa],
  'catalog.app_source_exists': [R.ImportIpa],
  'installer.kept_ipa_missing': [R.ImportIpa],
  'installer.wrong_app': [R.ImportIpa],
  'installer.version_unavailable': [R.ImportIpa],
  'installer.pairing_app_not_found': [R.Retry],
  'installer.certificate_not_stored': [R.Retry],

  'plist.invalid': [R.ChooseAnotherIpa, R.ReportIssue],
  'net.offline': [R.CheckNetwork, R.Retry],

  // signer: almost all are about the IPA itself
  'signer.invalid_macho': [R.ChooseAnotherIpa],
  'signer.encrypted_binary': [R.ChooseAnotherIpa],
  'signer.unsupported_arch': [R.ChooseAnotherIpa],
  // Another channel of a catalog app may support older iOS; otherwise an older build of the app is needed.
  'signer.unsupported_ios': [R.ChooseAnotherChannel, R.ChooseAnotherIpa],
  'signer.unsupported_device': [R.ChooseAnotherIpa],
  'signer.no_arm64_build': [R.ChooseAnotherIpa],
  'signer.no_header_space': [R.ChooseAnotherIpa, R.ReportIssue],
  'signer.zip_slip': [R.ChooseAnotherIpa],
  'signer.invalid_certificate': [R.RevokeCertificate, R.Retry],
  'signer.pkcs12_password': [R.Retry],
  'signer.unknown_issuer': [R.UpdateSignet, R.CheckNetwork],
  'signer.invalid_bundle': [R.ChooseAnotherIpa],
  'signer.invalid_profile': REPORT,
  'signer.extension_prefix': [R.ChooseAnotherIpa],
  'signer.profile_mismatch': REPORT,
  'signer.profile_expired': [R.CheckClock, R.Retry],
  'signer.cert_not_in_profile': [R.Retry],
  'signer.device_not_provisioned': [R.Retry],

  // installer
  'installer.step_failed': REPORT,
  'installer.prompt_cancelled': [R.Retry],
  'installer.certificate_machine_id_missing': [R.RevokeCertificate, R.Retry],
  'installer.team_required': [R.ChooseTeam],
  // The run can't fix input the user must edit back on Preload; its error text says what to change.
  'installer.duplicate_bundle_ids': [R.EditApps],

  // rpc: the UI and the Engine disagree (a version mismatch or a bug), or the Engine went away
  'rpc.invalid_message': [R.UpdateSignet, R.ReportIssue],
  'rpc.disconnected': [R.Retry, R.ReportIssue],
  'rpc.timeout': [R.Retry, R.ReportIssue],

  'internal.aborted': [R.Retry],
  'internal.unexpected': REPORT
} as const satisfies Readonly<Record<ErrorCode, readonly R[]>>
