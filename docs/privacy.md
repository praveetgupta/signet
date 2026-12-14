[← Back to README](../README.md) · [Installing →](installing.md)

# Privacy

Last updated: 13 December 2026

Signet is a desktop application, not an account service. It has **no analytics, tracking, advertising, crash-reporting service, or Signet account**. The project does not receive your Apple ID, password, verification codes, device identifier, installed-app list, or files unless you deliberately include them in a GitHub issue or another support message.

## What stays on your computer

Signet stores its working data in the operating system's application-data folder:

- Windows: `%APPDATA%\Signet`
- macOS: `~/Library/Application Support/Signet`
- Linux: `~/.config/Signet`

That folder can contain:

- `secrets.enc` and `secrets.key` — saved Apple ID sessions, saved passwords if you choose to keep them, certificate private keys, and pairing records. They are stored in an AES-256-GCM encrypted file whose key is protected by the operating-system keychain where one is available. On Linux without a real keyring, secrets are kept only for the running session instead of being written without protection.
- `anisette.json` — the pseudonymous machine identity used for Apple sign-in. It is not an Apple credential.
- `sources.json` — app sources you enabled or added.
- `installed.json` and `kept/` — installation metadata and original app files kept so installed apps can be refreshed.
- `downloads/` — verified catalog and URL downloads, validated catalog/source icons, plus hidden interrupted-download data that lets a failed download resume. Completed downloads are kept within a 4 GiB least-recently-used soft cap; active or recently used entries can take it above that size. **Settings → General → Download cache** shows its size and can clear it.
- `scratch/` — temporary signing and installation work.
- `sigstore/` and `sigstore-apple-config/` — public verification material used when checking Signet updates and the signed Apple client configuration.
- `apple-client-config.json` — the last verified public Apple client/endpoints configuration and its signature bundle. It contains no account, device or personal data and is reused offline.
- `background-mode.json` — whether you opted into keeping Signet running behind the macOS menu-bar or Windows system-tray icon. It contains no account or device data. If you also choose **Open at login**, that choice is registered with the operating system's login-item mechanism rather than stored here.
- Chromium's `Local Storage` data — interface preferences such as theme, language, page selections, the setup guide, and automatic-refresh settings/retry backoff. Retry state uses a one-way digest of the selected device/account, app bundle identity, and expiry so the same transient failure is not retried too soon after a restart without storing those identifiers together in plain text. It never leaves the computer.

Application logs are kept in memory for the log viewer and are redacted before display: passwords, tokens, private keys, Apple IDs, device identifiers, home-directory account names, cookies, and similar fields are masked. Diagnostics are not uploaded automatically. A GitHub issue is opened only when you choose it, and nothing is posted until you submit it there. After a successful device install or refresh, the validation-report action can prefill the Signet version, operating-system detail when the desktop knows it (otherwise only its family), device model/iOS version, connection, flow and a successful result; it never prefills Apple IDs, account identifiers, UDIDs, paths, serial numbers or app-file names. After a failure, the report-problem action can prefill the structured bug form with the error code, Signet version, the same operating-system detail, device model/iOS version and the same redacted diagnostics the app offers to copy; review them before submitting.

Uninstalling the application does not necessarily remove this application-data folder. Sign accounts out in the app before uninstalling, or remove the folder yourself, if you want the local data deleted.

## What Signet contacts

Signet contacts network services for the feature being used, plus the signed update and compatibility checks described here:

| Service | Why | What is sent |
|---|---|---|
| `gsa.apple.com` | Apple ID authentication and two-factor verification | The Apple ID, password or verification code when you enter them, authentication protocol data, and machine/anisette identity headers |
| `developerservices2.apple.com` | Teams, certificates, App IDs, device registration, and provisioning profiles | Your Apple session credentials and signing/provisioning requests |
| An anisette server | Apple requires machine-identity data during sign-in | Machine/anisette provisioning data. Apple passwords and verification codes are not sent to the anisette server |
| `servers.sidestore.io` | Discovers public anisette servers | A normal HTTPS request; no Apple credentials |
| `raw.githubusercontent.com/praveetgupta/signet` | Reads Signet's catalog manifest | A normal HTTPS request; no account data |
| `raw.githubusercontent.com` upstream app repositories, or their GitHub release assets | Reads official raster icons for catalog apps | A normal HTTPS image request; no account data |
| `buildbot.libretro.com` | Downloads the official RetroArch IPA when you choose it | A normal HTTPS file request; no account data |
| `downloads.scummvm.org` | Downloads the official ScummVM IPA when you choose it | A normal HTTPS file request; no account data |
| `api.github.com`, `github.com` and GitHub release hosts | Resolves and downloads catalog apps, checks installed catalog apps for updates, and resolves Signet updates | Release/file requests; no Apple account data |
| `praveetgupta.github.io/signet` | Reads the signed emergency Apple client configuration when Signet starts and its cached copy is stale, then re-checks it hourly while Signet runs | A normal HTTPS request; no account data |
| Sigstore public infrastructure | Verifies that a Signet update came from this repository's release workflow and that the Apple client configuration came from its Pages workflow | Public transparency-log verification requests and update/configuration proof material |
| `apps.sidestore.io` | Reads the built-in SideStore app source | A normal HTTPS request; no account data |
| Hosts named by app sources' `iconURL` metadata | Reads decorative source app icons | A normal HTTPS image request; the icon host can see its normal request metadata |
| User-added app sources and direct `.ipa` links | Reads and downloads apps you explicitly choose | Whatever HTTPS request is needed for that source or file; the source operator can see its normal request metadata |

Device communication happens locally over USB or your local network. Pairing records and device trust state remain on the computer and device. The Devices screen abbreviates the UDID so it is not exposed in casual screenshots; copying the whole identifier is a separate deliberate action.

When an installed app already uses AltKit, Signet writes the target device's UDID into that app's existing `ALTDeviceID` key so the integration can work on the intended device. If the app lacks `ALTServerID`, Signet writes an empty no-preference marker rather than a server identity. This can enable the app's own AltServer integration: UTM, for example, may contact a discovered local AltServer for JIT and send the device UDID/process ID required by that request. Signet does not run or impersonate the server; iOS still controls local-network access.

## Third parties

Apple, GitHub, Sigstore, SideStore, anisette-server operators, app-source operators, app release hosts, and the third-party apps you install have their own privacy practices. Signet does not control what those services or apps log or transmit once you use them. Public anisette servers are community infrastructure; you can choose another server or run your own in Signet's settings.

## Your choices

- Use Signet without saving your Apple password; Signet will ask again when a saved session expires.
- Sign out of an Apple ID in the app to remove its saved account session and password.
- Remove app sources you added.
- Clear the download cache in Settings. This does not remove installed apps, accounts, pairing files, or signed IPAs you explicitly saved.
- Use another anisette server or host your own.
- Delete Signet's application-data folder to remove local application state.

## Security reports and questions

Report vulnerabilities privately through [SECURITY.md](SECURITY.md). General questions and non-sensitive bugs can be reported in [GitHub issues](https://github.com/praveetgupta/signet/issues). Never post passwords, verification codes, private keys, pairing files, certificates, or full device identifiers.
