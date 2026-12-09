# Signet security model

## Sensitive assets

Signet handles highly sensitive local material:

- Apple ID passwords and 2FA codes;
- Apple session tokens;
- device pairing records;
- signing private keys and certificates;
- provisioning profiles;
- device UDIDs and serial numbers;
- user IPA files and app data metadata.

These assets must never appear in logs, screenshots, telemetry, examples, commits, or issue reports.

## Rules

1. Passwords and 2FA codes are used in memory for authentication and are not written to disk.
2. Apple session tokens and signing private keys use the operating system credential store when one is available (macOS Keychain, Windows Credential Manager, or Linux Secret Service). If no unlocked OS store exists, they fall back to Signet's owner-only per-user data directory and Diagnostics warns about that state.
3. Network traffic for account authentication goes only to Apple endpoints required for authentication and provisioning.
4. Anisette providers never receive Apple ID credentials, passwords, verification codes, session tokens, pairing files, certificates, or private keys.
5. TLS verification is never disabled.
6. Apple proprietary binaries are not bundled or redistributed.
7. Logs redact emails, UDIDs, serial numbers, session identifiers, tokens, keys, and pairing data.
8. Auto-update payloads must be signature- or checksum-verified before execution.
9. No analytics or telemetry in the default build.

## Threat boundaries

### In scope

- malicious or malformed IPA files;
- local process isolation and least privilege;
- credential disclosure through logs or diagnostics;
- man-in-the-middle attacks against Apple/device network traffic;
- compromised update artifacts;
- accidental leakage in bug reports.

### Out of scope / explicitly rejected

- bypassing Apple provisioning limits;
- enterprise certificate abuse;
- exploit-based installation;
- decrypting App Store DRM;
- distributing apps to devices the user does not control.

## Data deletion

Uninstalling Signet should offer two explicit choices:

- remove the application only;
- remove the application plus local sessions, signing material, pairing exports, and refresh registry.

Deletion must never be ambiguous because revocation or loss of signing material can affect previously installed apps.

## Reporting vulnerabilities

Do not open public issues for vulnerabilities. Use GitHub private vulnerability reporting when enabled, and never attach credentials, pairing files, certificates, private keys, or unredacted device identifiers.


## Direct URL downloads

Direct package URLs are streamed to disk with TLS verification, a hard size cap, and no support for embedded URL credentials. Non-loopback plain HTTP is refused. Downloaded packages are stored by the SHA-256 digest of their exact bytes, which prevents a changed upstream URL from silently replacing the package a previously installed app will renew from. Users can clear that cache manually in Settings; a later renewal may need network access to download the original package again.
