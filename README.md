# Signet

**A polished open-source desktop companion for installing open apps on your own iPhone or iPad — without Xcode, a Mac, or a paid Apple Developer Program membership.**

Signet is built for Windows and macOS first, with Linux support as well. Its TypeScript device/signing engine is extensively tested in CI, and the fork focuses on a calm, trustworthy, first-party-quality user experience.


![Signet's open-app catalog and preload screen](docs/assets/app-catalog.png)

![Signet's guided first-run setup](docs/assets/setup-guide.png)

> **Status:** alpha foundation. Signet is a license-compliant hard fork of [IPAForge](https://github.com/IPAForge/ipaforge), keeping its extensively tested engine and feature depth while evolving the product identity, onboarding, visual design, catalog, release process, and support model. Real-device validation for the Signet fork remains ongoing and is tracked honestly in the [validation matrix](docs/validation.md).

## Download

Visit the [Signet website](https://praveetgupta.github.io/signet/) for the product overview, [interactive browser demo](https://praveetgupta.github.io/signet/demo/), [setup guide](https://praveetgupta.github.io/signet/guide/), and [download verification guide](https://praveetgupta.github.io/signet/verify/), or get the latest alpha directly from [GitHub Releases](https://github.com/praveetgupta/signet/releases). Windows users should choose the `.exe` installer, macOS users the `.dmg` for their Mac architecture, and Linux users the `.AppImage` or native package.

## What it does

- Installs SideStore, AltStore Classic, LiveContainer, Delta, PPSSPP, ARMSX2, Play!, Manic EMU, Aidoku, Tsumiru, iTorrent, Code, Bitwarden Authenticator, TwinDesk, Open Screen Sharing, Reynard, Fladder, iSH, LinuxRunner, Andarium, RetroArch, ScummVM, Provenance, DolphiniOS, VCMI, XeniOS, UTM, UTM SE, other catalog apps, local `.ipa` or zipped `.ipa` files, and direct app-archive download links with a free or paid Apple ID.
- Works from Windows, macOS, and Linux; Windows uses Apple's Apple Devices/iTunes device-service components without redistributing them.
- Refreshes apps automatically before free-account seven-day profiles expire when the device is reachable. On macOS and Windows, Signet can stay behind the menu-bar/system-tray icon and open at login so renewal continues after the window closes.
- Handles Apple ID sign-in, two-factor authentication, anisette-server failover, developer-team state, certificates, App IDs, profiles, pairing, and installation progress.
- Shows free-account limits before acting: seven-day profiles, three free-profile apps per device, and Apple's App ID quota.
- Shows what an inspected app declares before installation: permission prompts and explanations, background modes, file/link sharing, tracking and collected-data privacy entries, required-reason APIs, and insecure-network exceptions.
- Tracks installed apps, expiration, refresh, update, removal, pairing files, SideStore repair, and developer-portal state.
- Supports app sources in the AltStore format plus a built-in catalog resolved from official project releases.
- Keeps credentials in OS-backed secret storage where available and writes shareable logs without passwords, tokens, or device identifiers.
- Updates itself only from signed Signet releases published by this repository's release workflow.

## Privacy

Signet has no analytics, tracking, advertising, crash-reporting service, or Signet account. Credentials and device data stay on your computer except for the Apple, catalog, update, anisette, and app-source services needed for the action you choose. Read the full [privacy notice](docs/privacy.md), [code signing policy](docs/code-signing-policy.md), and maintainer [security review](docs/security-review.md).

## Legal and platform boundaries

Signet is not affiliated with Apple. It signs apps with the user's own Apple ID and does not bypass DRM, device activation, Apple's free-account quotas, or paid-developer entitlements. Apple controls the private service behavior that makes third-party signing possible and can change or restrict it; Signet's job is to handle that honestly and recover cleanly, not to promise permanence. Users are responsible for having the right to install the apps they choose. Apple proprietary device-support software is never bundled.

## Important license and attribution

Signet is derived from IPAForge, originally created by Dan Motpan and contributors. See [NOTICE](NOTICE). Because IPAForge is AGPL-3.0-or-later, Signet is also distributed under [AGPL-3.0-or-later](LICENSE). Third-party runtime package notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and are audited in CI.

This means Signet can be sold or distributed commercially, but it cannot be made proprietary: recipients and network users must receive the corresponding source under the same license, and others may legally inspect, modify, redistribute, or fork it. A sustainable paid model therefore has to sell trusted signed builds, convenience, updates, support, hosting, or services — not secrecy.

## Requirements

| Platform | Requirement |
|---|---|
| Windows 10/11 | Apple Devices from the Microsoft Store, or iTunes, providing Apple Mobile Device Service |
| macOS | No additional device-service package |
| Linux | `usbmuxd` from the distribution package manager |

You also need an Apple ID (a free account works), an iPhone or iPad with a passcode, and a USB data cable for first setup. Recent iOS versions may require Developer Mode and additional trust/pairing steps.

## Build from source

Prerequisites: Node.js 22 or later and pnpm 12.

```bash
pnpm install
pnpm --filter @signet/desktop dev   # desktop app with hot reload
pnpm --filter @signet/ui dev        # browser UI against a simulated engine
pnpm verify                           # lint, types, architecture, locales, tests
```

## Product principles

1. **No dark patterns.** Apple's constraints are explained before the user spends quota or time.
2. **No credential secrecy theater.** Security comes from correct local handling, TLS, verification, and least privilege — not closed source.
3. **Recovery over dead ends.** Errors should say what happened, what can be tried next, and what data is safe to share.
4. **Open means open.** Upstream attribution stays visible, source stays available, and users keep the freedoms guaranteed by the AGPL.
