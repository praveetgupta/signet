[← Back to README](../README.md) · [Installing →](installing.md)

# Code signing policy

Last updated: 9 December 2026

This page explains how Signet releases are produced, which signatures mean what, and who is allowed to approve a signed release.

## Release origin

Every public installer is built by this repository's GitHub Actions release workflow from a version tag. The workflow publishes:

- the installer or package for each operating system;
- `SHA256SUMS.txt`, covering every published file;
- a GitHub build-provenance attestation for the checksummed files;
- a Sigstore bundle beside every file, named `<file>.sigstore.json`;
- `LICENSE`, `NOTICE`, and `THIRD_PARTY_NOTICES.md`.

The Sigstore certificate identity must be this repository's release workflow at the release tag:

```text
https://github.com/praveetgupta/signet/.github/workflows/release.yml@refs/tags/v<version>
```

The certificate issuer must be:

```text
https://token.actions.githubusercontent.com
```

Signet's automatic updater performs the same check before installing an update. A file whose signature is missing, altered, or made by any other workflow or repository is refused. The build-provenance attestation is an additional independent check that the checksummed file came from this repository's GitHub Actions build; the updater still uses the stricter tag-bound Sigstore identity.

See [Checking a download](installing.md#checking-a-download) for the exact verification command.

## Platform signatures

### macOS

Alpha releases are signed with Signet's stable self-signed certificate. That gives versions a consistent local code-signing identity, which helps the keychain recognise the app across updates. It is **not** Apple notarisation and does not prove release authenticity; use the Sigstore check above for that.

Apple notarisation requires a Developer ID certificate from the Apple Developer Program. It is **not active yet**. The release workflow is already prepared to switch automatically when these five repository secrets are all present: `APPLE_DEVELOPER_ID_P12`, `APPLE_DEVELOPER_ID_PASSWORD`, `APPLE_NOTARY_KEY_P8`, `APPLE_NOTARY_KEY_ID`, and `APPLE_NOTARY_ISSUER`. When active, electron-builder signs with the Developer ID certificate, notarises and staples the app, and CI validates the stapled result. Pull-request packaging never uses those trusted secrets.

### Windows

Alpha releases are not yet signed with a public Windows publisher certificate. SmartScreen can therefore warn more strongly than it will once a consistent publisher identity exists.

A valid certificate does not remove every warning immediately. Microsoft SmartScreen builds reputation for both the publisher identity and each file hash, so even a properly signed new release can warn until reputation accumulates. Signet's release-authenticity guarantee remains the Sigstore signature. The planned publisher-certificate decision is documented in [Windows distribution](design/windows-distribution.md).

### Linux

Linux packages and AppImages do not have a platform-wide publisher-signature equivalent in this release flow. Verify them with the published checksum and Sigstore bundle.

## Release roles

Signet currently has one maintainer. The roles required for a release are therefore held by the same person:

- **Committer and reviewer:** [Praveet Gupta](https://github.com/praveetgupta)
- **Release approver:** [Praveet Gupta](https://github.com/praveetgupta)

External pull requests require review before merge. Release signing or publication must use `.github/workflows/release.yml` in this repository; Signet's updater accepts only that workflow identity, not a fork's.

If additional maintainers join, this section must distinguish the people allowed to commit without review, review external changes, and approve signed releases.

## User privacy and system changes

Signet has no analytics, tracking, advertising, crash-reporting service, or Signet account. It contacts network services only for the feature being used. The details are in the [privacy notice](privacy.md).

Signet installers provide normal operating-system uninstallation. The application-data folder can be left behind so accounts and installed-app state are not deleted unexpectedly; [uninstalling](installing.md#uninstalling) explains how to remove it.

## Changes to this policy

A change that weakens release verification, accepts another signing identity, changes who may approve releases, or removes platform-signature requirements must be documented here before or with the release that uses it.

Report vulnerabilities privately through [SECURITY.md](SECURITY.md).
